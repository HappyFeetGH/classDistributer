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
    method: str
    pairViolation: Optional[int] = None
    maxGradeDevScaled: Optional[int] = None
    seed: Optional[int] = None
    error: Optional[str] = None

class SolveResponse(BaseModel):
    assignment: Dict[str, str]   # class letter/string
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
    assignment, metrics = solve_many(req.students, req.bannedGroups, req.classes, runs=20, time_limit_sec=0.5)
    if assignment is None:
        return {"assignment": {}, "metrics": {"method": "none", "error": metrics.get("error", "no solution")}}
    return {"assignment": assignment, "metrics": metrics}



from ortools.sat.python import cp_model
import random
from typing import Dict, List, Tuple, Optional

def _bounds(total: int, k: int) -> Tuple[int, int]:
    base = total // k
    return base, base + 1  # 항상 ±1 범위

def solve_once(students, banned_groups, classes: List[str], time_limit_sec: float, seed: int):
    k = len(classes)
    if k <= 0:
        return None, {"error": "classes가 비어 있습니다."}

    model = cp_model.CpModel()
    n = len(students)

    # x[i][c] = 학생 i가 반 c에 배정되면 1
    x = [[model.NewBoolVar(f"x_{i}_{c}") for c in range(k)] for i in range(n)]

    # 각 학생은 정확히 한 반
    for i in range(n):
        model.Add(sum(x[i][c] for c in range(k)) == 1)

    male_idx = [i for i,s in enumerate(students) if s.gender == "M"]
    female_idx = [i for i,s in enumerate(students) if s.gender == "F"]

    m_total = len(male_idx)
    f_total = len(female_idx)
    t_total = n

    m_lo, m_hi = _bounds(m_total, k)
    f_lo, f_hi = _bounds(f_total, k)
    t_lo, t_hi = _bounds(t_total, k)

    # 하드 제약: 각 반의 남/여/총원은 자동 목표치 범위(±1) 안에 들어가게
    for c in range(k):
        mcnt = sum(x[i][c] for i in male_idx)
        fcnt = sum(x[i][c] for i in female_idx)
        model.Add(mcnt >= m_lo)
        model.Add(mcnt <= m_hi)
        model.Add(fcnt >= f_lo)
        model.Add(fcnt <= f_hi)
        model.Add(mcnt + fcnt >= t_lo)
        model.Add(mcnt + fcnt <= t_hi)

    # (A) 금지그룹 겹친 "쌍" 최소화 (소프트)
    id_to_i = {s.id: i for i, s in enumerate(students)}
    pair_terms = []

    for g in banned_groups:
        ids = [sid for sid in g if sid in id_to_i]
        for a in range(len(ids)):
            for b in range(a + 1, len(ids)):
                i = id_to_i[ids[a]]
                j = id_to_i[ids[b]]

                same_ij = model.NewBoolVar(f"same_{i}_{j}")

                # same_ij == OR_c (x[i,c] AND x[j,c])
                # 그룹 크기가 작으니 AND를 선형화로 구현
                and_terms = []
                for c in range(k):
                    y = model.NewBoolVar(f"y_{i}_{j}_{c}")
                    model.Add(y <= x[i][c])
                    model.Add(y <= x[j][c])
                    model.Add(y >= x[i][c] + x[j][c] - 1)
                    and_terms.append(y)

                # 한 학생은 한 반만 가므로 and_terms 합은 0 또는 1
                model.Add(sum(and_terms) == same_ij)
                pair_terms.append(same_ij)

    pair_violation = model.NewIntVar(0, 10_000, "pair_violation")
    model.Add(pair_violation == (sum(pair_terms) if pair_terms else 0))

    # (B) 등급 균형(최대편차 최소화) - 정수화(스케일 K)
    grades = ["A","B","C","D"]
    grade_idx = {g: [i for i,s in enumerate(students) if s.grade == g] for g in grades}
    total_g = {g: len(grade_idx[g]) for g in grades}

    dev_vars = []
    for g in grades:
        for c in range(k):
            count_gc = model.NewIntVar(0, n, f"count_{g}_{c}")
            model.Add(count_gc == sum(x[i][c] for i in grade_idx[g]))
            expr = model.NewIntVar(-k*n, k*n, f"expr_{g}_{c}")
            model.Add(expr == k * count_gc - total_g[g])
            dev = model.NewIntVar(0, k*n, f"dev_{g}_{c}")
            model.AddAbsEquality(dev, expr)
            dev_vars.append(dev)

    max_grade_dev = model.NewIntVar(0, k*n, "max_grade_dev")
    if dev_vars:
        model.AddMaxEquality(max_grade_dev, dev_vars)
    else:
        model.Add(max_grade_dev == 0)

    # 목적함수: 금지쌍 위반을 1순위로 강하게 줄이고, 그 다음 등급 편차
    BIG = 100_000
    model.Minimize(pair_violation * BIG + max_grade_dev)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = float(time_limit_sec)  # 시간 제한 [web:159]
    solver.parameters.random_seed = int(seed)                      # seed 다양화 [web:450]
    # 디버깅 시:
    # solver.parameters.log_search_progress = True  # 진행 로그 [web:90]

    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None, {"error": f"CP-SAT no solution status={status}"}

    assignment: Dict[str,str] = {}
    for i,s in enumerate(students):
        for c in range(k):
            if solver.Value(x[i][c]) == 1:
                assignment[s.id] = classes[c]
                break

    return assignment, {
        "method": "cpsat",
        "pairViolation": int(solver.Value(pair_violation)),
        "maxGradeDevScaled": int(solver.Value(max_grade_dev)),
        "seed": seed,
    }

def greedy_fallback(students, banned_groups, classes, seed: int):
    rng = random.Random(seed)
    k = len(classes)

    male_idx = {s.id for s in students if s.gender == "M"}
    female_idx = {s.id for s in students if s.gender == "F"}

    # 목표치
    m_lo, m_hi = _bounds(sum(1 for s in students if s.gender=="M"), k)
    f_lo, f_hi = _bounds(sum(1 for s in students if s.gender=="F"), k)
    t_lo, t_hi = _bounds(len(students), k)

    # 각 반 현재 카운트/구성
    cls_students = {c: [] for c in classes}
    m_cnt = {c: 0 for c in classes}
    f_cnt = {c: 0 for c in classes}

    # 금지쌍 집합(빠른 평가)
    forbid_pairs = set()
    for g in banned_groups:
        ids = [sid for sid in g]
        for i in range(len(ids)):
            for j in range(i+1, len(ids)):
                a, b = ids[i], ids[j]
                forbid_pairs.add((a,b))
                forbid_pairs.add((b,a))

    arr = students[:]
    rng.shuffle(arr)

    def cost(student_id: str, c: str) -> int:
        # 금지쌍 증가(가중치 큼) + 성별/총원 목표 벗어남(가중치 중간)
        p = 0
        for other in cls_students[c]:
            if (student_id, other) in forbid_pairs:
                p += 1000
        # 성별/총원 초과는 강하게 회피
        tot = len(cls_students[c]) + 1
        if tot > t_hi: p += 10_000
        if student_id in male_idx and m_cnt[c] + 1 > m_hi: p += 10_000
        if student_id in female_idx and f_cnt[c] + 1 > f_hi: p += 10_000
        return p

    assignment = {}
    for s in arr:
        best = min(classes, key=lambda c: cost(s.id, c))
        assignment[s.id] = best
        cls_students[best].append(s.id)
        if s.id in male_idx: m_cnt[best] += 1
        if s.id in female_idx: f_cnt[best] += 1

    # 간단한 지표
    pair_violation = 0
    for c in classes:
        ids = cls_students[c]
        for i in range(len(ids)):
            for j in range(i+1, len(ids)):
                if (ids[i], ids[j]) in forbid_pairs:
                    pair_violation += 1

    return assignment, {"method": "greedy", "pairViolation": pair_violation, "seed": seed}

def solve_many(students, banned_groups, classes, runs: int = 20, time_limit_sec: float = 0.5):
    best = []
    for _ in range(runs):
        seed = random.randint(1, 2_000_000_000)
        a, m = solve_once(students, banned_groups, classes, time_limit_sec, seed)
        if a is not None:
            best.append((a, m))

    if best:
        # 1) 금지쌍 최소 → 2) 등급편차 최소 → 3) 랜덤 선택
        min_pair = min(item[1]["pairViolation"] for item in best)
        cand = [item for item in best if item[1]["pairViolation"] == min_pair]
        min_dev = min(item[1]["maxGradeDevScaled"] for item in cand)
        cand2 = [item for item in cand if item[1]["maxGradeDevScaled"] == min_dev]
        return random.choice(cand2)

    # 폴백
    seed = random.randint(1, 2_000_000_000)
    a, m = greedy_fallback(students, banned_groups, classes, seed)
    return a, m
