from fastapi import FastAPI
from pydantic import BaseModel
from typing import List, Dict, Literal, Optional

ClassLetter = Literal["A","B","C","D","E","F"]

class Student(BaseModel):
    id: str
    currentClass: int
    currentNo: int
    name: str
    gender: Literal["M","F","U"]
    grade: Literal["A","B","C","D","U"]
    note: str

class SolveRequest(BaseModel):
    students: List[Student]
    bannedGroups: List[List[str]]
    classes: List[ClassLetter]

class SolveMetrics(BaseModel):
    pairViolation: Optional[int] = None
    maxGradeDevScaled: Optional[int] = None
    seed: Optional[int] = None
    error: Optional[str] = None

class SolveResponse(BaseModel):
    assignment: Dict[str, ClassLetter]
    metrics: SolveMetrics

from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/solve", response_model=SolveResponse)
def solve(req: SolveRequest):
    m = sum(1 for s in req.students if s.gender == "M")
    f = sum(1 for s in req.students if s.gender == "F")
    u = sum(1 for s in req.students if s.gender == "U")
    print("[solve] students=", len(req.students), "M=", m, "F=", f, "U=", u, "groups=", len(req.bannedGroups))
    # print(req.model_dump())  # (Pydantic2) 필요하면 전체 출력

from ortools.sat.python import cp_model
import random
from typing import Dict, List, Tuple

CLASSES = ["A","B","C","D","E","F"]

def solve_once(students, banned_groups, time_limit_sec: float, seed: int):
    # students: List[Student] (pydantic 모델)
    # banned_groups: List[List[str]] (id 리스트)
    # 성별 미분류는 프론트에서 제외하고 들어온다고 가정

    # --- 사전 검증(불가능하면 바로 에러) ---
    males = [s for s in students if s.gender == "M"]
    females = [s for s in students if s.gender == "F"]

    if len(males) != 78:
        return None, {"error": f"남학생 수가 {len(males)}명입니다(78명 필요)."}
    if len(females) != 65:
        return None, {"error": f"여학생 수가 {len(females)}명입니다(65명 필요)."}

    model = cp_model.CpModel()

    n = len(students)
    m = len(CLASSES)

    # x[i][c] = 학생 i가 반 c에 배정되면 1
    x = [[model.NewBoolVar(f"x_{i}_{c}") for c in range(m)] for i in range(n)]

    # 각 학생은 정확히 한 반
    for i in range(n):
        model.Add(sum(x[i][c] for c in range(m)) == 1)

    # 성별 카운트
    male_idx = [i for i,s in enumerate(students) if s.gender == "M"]
    female_idx = [i for i,s in enumerate(students) if s.gender == "F"]

    for c in range(m):
        model.Add(sum(x[i][c] for i in male_idx) == 13)     # 남 13 하드
        fc = sum(x[i][c] for i in female_idx)
        model.Add(fc >= 10)                                  # 여 10/11 하드
        model.Add(fc <= 11)

    # -------------------------
    # (A) 금지그룹 “겹친 쌍” 패널티
    # -------------------------
    # pair_violation = sum_{(i,j) in all_pairs_in_groups} same_class_ij
    id_to_i = {s.id: i for i,s in enumerate(students)}
    pair_terms = []

    for g in banned_groups:
        ids = [sid for sid in g if sid in id_to_i]
        for a in range(len(ids)):
            for b in range(a+1, len(ids)):
                i = id_to_i[ids[a]]
                j = id_to_i[ids[b]]

                # same_ij는 {0,1}. 같은 반이면 1.
                y = []
                for c in range(m):
                    y_ic = model.NewBoolVar(f"y_{i}_{j}_{c}")
                    # y_ic == x[i,c] AND x[j,c]
                    # AND를 직접 쓰기 어려우니 BoolAnd를 조건부로 묶는 패턴을 쓸 수 있음 [web:377]
                    model.AddBoolAnd([x[i][c], x[j][c]]).OnlyEnforceIf(y_ic)
                    model.AddBoolOr([x[i][c].Not(), x[j][c].Not()]).OnlyEnforceIf(y_ic.Not())
                    y.append(y_ic)

                same_ij = model.NewIntVar(0, 1, f"same_{i}_{j}")
                model.Add(sum(y) == same_ij)  # 둘 다 한 반에만 배정되므로 합은 0 또는 1
                pair_terms.append(same_ij)

    pair_violation = model.NewIntVar(0, 10_000, "pair_violation")
    model.Add(pair_violation == sum(pair_terms) if pair_terms else 0)

    # -------------------------
    # (B) 등급 최대편차(평균 대비) 최소화
    # -------------------------
    # 평균 = total_g / 6 (분수)라서,
    # dev_scaled = | 6*count_g_c - total_g | 를 쓰면 정수만으로 편차를 다룰 수 있음. [web:79]
    grades = ["A","B","C","D"]
    grade_idx = {g: [i for i,s in enumerate(students) if s.grade == g] for g in grades}
    total_g = {g: len(grade_idx[g]) for g in grades}

    dev_vars = []
    for g in grades:
        for c in range(m):
            count_gc = model.NewIntVar(0, 40, f"count_{g}_{c}")
            model.Add(count_gc == sum(x[i][c] for i in grade_idx[g]))

            expr = model.NewIntVar(-1000, 1000, f"expr_{g}_{c}")
            model.Add(expr == 6 * count_gc - total_g[g])

            dev = model.NewIntVar(0, 1000, f"dev_{g}_{c}")
            model.AddAbsEquality(dev, expr)  # 절댓값은 AddAbsEquality로 만들 수 있음 [web:375]
            dev_vars.append(dev)

    max_grade_dev = model.NewIntVar(0, 1000, "max_grade_dev")
    if dev_vars:
        model.AddMaxEquality(max_grade_dev, dev_vars)
    else:
        model.Add(max_grade_dev == 0)

    # -------------------------
    # 목적함수(우선순위 강제용 가중치)
    # pair_violation을 먼저 줄이고, 그 다음 max_grade_dev를 줄이기 위해 큰 가중치 사용
    # -------------------------
    BIG = 100_000
    model.Minimize(pair_violation * BIG + max_grade_dev)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = float(time_limit_sec)  # 시간 제한 [web:159]
    solver.parameters.random_seed = int(seed)                      # 시드(다양화) [web:90]

    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None, {"error": "해답을 찾지 못했습니다(제약 충돌 가능)."}

    assignment: Dict[str,str] = {}
    for i,s in enumerate(students):
        for c in range(m):
            if solver.Value(x[i][c]) == 1:
                assignment[s.id] = CLASSES[c]
                break

    metrics = {
        "pairViolation": int(solver.Value(pair_violation)),
        "maxGradeDevScaled": int(solver.Value(max_grade_dev)),  # 6배 스케일(설명용)
        "seed": seed,
    }
    return assignment, metrics


def solve_many(students, banned_groups, runs: int = 20, time_limit_sec: float = 0.5):
    best = []
    for k in range(runs):
        seed = random.randint(1, 2_000_000_000)
        a, m = solve_once(students, banned_groups, time_limit_sec, seed)
        if a is None:
            continue
        best.append((a, m))

    if not best:
        return None, {"error": "모든 시도에서 해답을 찾지 못했습니다."}

    # 1) pairViolation 최소
    min_pair = min(item[1]["pairViolation"] for item in best)
    cand = [item for item in best if item[1]["pairViolation"] == min_pair]

    # 2) maxGradeDevScaled 최소
    min_dev = min(item[1]["maxGradeDevScaled"] for item in cand)
    cand2 = [item for item in cand if item[1]["maxGradeDevScaled"] == min_dev]

    # 3) 랜덤 선택
    a, m = random.choice(cand2)
    return a, m
