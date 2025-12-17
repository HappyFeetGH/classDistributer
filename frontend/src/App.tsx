import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";

import type { Student, StudentRow } from "./types/student";
import { mapStudents } from "./lib/mapStudents";
import { mapConstraintsAoA } from "./lib/mapConstraints";
import { Board } from "./components/Board";

const SOLVE_URL = "http://127.0.0.1:8000/solve";
const UNASSIGNED = "UNASSIGNED";

function makeClasses(k: number): string[] {
  const K = Math.max(1, Math.min(26, Math.floor(k)));
  return Array.from({ length: K }, (_, i) => String.fromCharCode("A".charCodeAt(0) + i));
}

export default function App() {
  // files
  const [studentsFile, setStudentsFile] = useState<File | null>(null);
  const [constraintsFile, setConstraintsFile] = useState<File | null>(null);

  // parsed raw data
  const [rawRows, setRawRows] = useState<StudentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  // constraints parse
  const [bannedGroups, setBannedGroups] = useState<string[][]>([]);
  const [constraintsErrors, setConstraintsErrors] = useState<string[]>([]);
  const [constraintsWarnings, setConstraintsWarnings] = useState<string[]>([]);

  // solver + board
  const [solveError, setSolveError] = useState<string | null>(null);
  const [classCount, setClassCount] = useState<number>(6);
  const [placement, setPlacement] = useState<Record<string, string>>({});

  const mapped = useMemo(() => mapStudents(rawRows), [rawRows]);
  const students: Student[] = mapped.data;

  const classes = useMemo(() => makeClasses(classCount), [classCount]);

  const studentsByContainer = useMemo(() => {
    const result: Record<string, Student[]> = Object.fromEntries(
      [...classes, UNASSIGNED].map((c) => [c, []])
    );

    for (const s of students) {
      const c = placement[s.id] ?? UNASSIGNED;
      (result[c] ?? (result[c] = [])).push(s);
    }

    const collator = new Intl.Collator("ko-KR");
    for (const key of Object.keys(result)) {
      result[key].sort((a, b) => collator.compare(a.name, b.name));
    }

    return result;
  }, [students, placement, classes]);

  const handleStudentsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.currentTarget.files?.[0] ?? null;
    setStudentsFile(f);
    setRawRows([]);
    setError(null);
    setPlacement({});
    e.currentTarget.value = "";
  };

  const handleConstraintsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.currentTarget.files?.[0] ?? null;
    setConstraintsFile(f);
    setBannedGroups([]);
    setConstraintsErrors([]);
    setConstraintsWarnings([]);
    e.currentTarget.value = "";
  };

  // students.xlsx 읽기
  useEffect(() => {
    if (!studentsFile) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        if (!(data instanceof ArrayBuffer)) {
          setError("파일을 ArrayBuffer로 읽지 못했습니다.");
          return;
        }
        const wb = XLSX.read(data);
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<StudentRow>(ws, { defval: "", raw: true });
        setRawRows(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    };
    reader.onerror = () => setError("students.xlsx 읽기 중 오류가 발생했습니다.");
    reader.readAsArrayBuffer(studentsFile);
  }, [studentsFile]);

  // constraints.xlsx 읽기
  useEffect(() => {
    if (!constraintsFile) return;

    if (students.length === 0) {
      setConstraintsWarnings(["students.xlsx를 먼저 업로드하세요."]);
      return;
    }

    const validIds = new Set(students.map((s) => s.id));
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        if (!(data instanceof ArrayBuffer)) {
          setConstraintsErrors(["파일을 ArrayBuffer로 읽지 못했습니다."]);
          return;
        }

        const wb = XLSX.read(data);
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: "",
          blankrows: false,
        });

        const mappedC = mapConstraintsAoA(aoa as unknown[][], validIds);
        setBannedGroups(mappedC.data);
        setConstraintsErrors(mappedC.errors);
        setConstraintsWarnings(mappedC.warnings);
      } catch (err) {
        setConstraintsErrors([err instanceof Error ? err.message : String(err)]);
      }
    };

    reader.onerror = () => setConstraintsErrors(["constraints.xlsx 읽기 중 오류가 발생했습니다."]);
    reader.readAsArrayBuffer(constraintsFile);
  }, [constraintsFile, students]);

  const handleSolve = async () => {
    try {
      setSolveError(null);

      const eligible = students.filter((s) => s.gender !== "U");
      const res = await fetch(SOLVE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          students: eligible,
          bannedGroups,
          classes,
        }),
      });

      if (!res.ok) {
        setSolveError(`서버 오류: ${res.status}`);
        return;
      }

      const data = await res.json();
      setPlacement(data.assignment ?? {});
      if (data.metrics?.error) setSolveError(data.metrics.error);
    } catch (e) {
      setSolveError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif" }}>
      <h2>학급 배치 도구</h2>

      <label>
        학생 데이터(xlsx):
        <input type="file" accept=".xlsx" onChange={handleStudentsChange} />
      </label>
      <div style={{ marginTop: 8 }}>선택된 파일: {studentsFile ? studentsFile.name : "(없음)"}</div>
      {error && <div style={{ marginTop: 12, color: "crimson" }}>에러: {error}</div>}

      <div style={{ marginTop: 12 }}>변환된 학생 수: {students.length}명</div>

      {mapped.errors.length > 0 && (
        <div style={{ marginTop: 12, color: "crimson" }}>
          <h3>입력 오류(수정 필요)</h3>
          <ul>
            {mapped.errors.slice(0, 20).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {mapped.warnings.length > 0 && (
        <div style={{ marginTop: 12, color: "#8a6d3b" }}>
          <h3>경고(계속 진행 가능)</h3>
          <ul>
            {mapped.warnings.slice(0, 20).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <label style={{ display: "block", marginTop: 12 }}>
        금지그룹 데이터(xlsx):
        <input type="file" accept=".xlsx" onChange={handleConstraintsChange} />
      </label>
      <div style={{ marginTop: 8 }}>
        선택된 파일: {constraintsFile ? constraintsFile.name : "(없음)"}
      </div>

      {constraintsErrors.length > 0 && (
        <div style={{ color: "crimson", marginTop: 12 }}>
          <h4>금지그룹 오류(수정 필요)</h4>
          <ul>
            {constraintsErrors.slice(0, 20).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {constraintsWarnings.length > 0 && (
        <div style={{ color: "#8a6d3b", marginTop: 12 }}>
          <h4>금지그룹 경고</h4>
          <ul>
            {constraintsWarnings.slice(0, 20).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <label>
          반 개수:
          <input
            type="number"
            min={1}
            max={26}
            value={classCount}
            onChange={(e) => setClassCount(Number(e.target.value))}
            style={{ marginLeft: 8, width: 80 }}
          />
        </label>
        <div style={{ marginTop: 8 }}>생성된 반: {classes.join(", ")}</div>

        <button disabled={students.length === 0} onClick={handleSolve}>
          자동배치
        </button>
        {solveError && <div style={{ marginTop: 8, color: "crimson" }}>solve 에러: {solveError}</div>}
      </div>

      <h3 style={{ marginTop: 20 }}>반 배치(드래그)</h3>
      <Board
        classes={classes}
        unassignedId={UNASSIGNED}
        studentsByContainer={studentsByContainer}
        onMove={(studentId, containerId) => {
          setPlacement((prev) => ({ ...prev, [studentId]: containerId }));
        }}
      />
    </div>
  );
}
