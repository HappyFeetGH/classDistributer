import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import type { Student, StudentRow } from "./types/student";
import { mapStudents } from "./lib/mapStudents";
import { mapConstraintsAoA } from "./lib/mapConstraints";


export default function App() {
  const [studentsFile, setStudentsFile] = useState<File | null>(null);
  const [rawRows, setRawRows] = useState<StudentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [constraintsFile, setConstraintsFile] = useState<File | null>(null);
  const [bannedGroups, setBannedGroups] = useState<string[][]>([]);
  const [constraintsErrors, setConstraintsErrors] = useState<string[]>([]);
  const [constraintsWarnings, setConstraintsWarnings] = useState<string[]>([]);

  const [assignment, setAssignment] = useState<Record<string, string>>({});
  const [solveError, setSolveError] = useState<string | null>(null);
  

  const handleStudentsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.currentTarget.files?.[0] ?? null;
    setStudentsFile(f);
    setRawRows([]);
    setError(null);
    e.currentTarget.value = "";
  };

  
  const mapped = useMemo(() => mapStudents(rawRows), [rawRows]);
  const students: Student[] = mapped.data;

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

        const json = XLSX.utils.sheet_to_json<StudentRow>(ws, {
          defval: "",
          raw: true,
        });

        setRawRows(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    };

    reader.onerror = () => setError("students.xlsx 읽기 중 오류가 발생했습니다.");
    reader.readAsArrayBuffer(studentsFile);
  }, [studentsFile]);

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

        const mapped = mapConstraintsAoA(aoa as unknown[][], validIds);
        setBannedGroups(mapped.data);
        setConstraintsErrors(mapped.errors);
        setConstraintsWarnings(mapped.warnings);
      } catch (err) {
        setConstraintsErrors([err instanceof Error ? err.message : String(err)]);
      }
    };

    reader.onerror = () => setConstraintsErrors(["constraints.xlsx 읽기 중 오류가 발생했습니다."]);
    reader.readAsArrayBuffer(constraintsFile);
  }, [constraintsFile, students]);

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif" }}>
      <h2>학급 배치 도구</h2>

      <label>
        학생 데이터(xlsx):
        <input type="file" accept=".xlsx" onChange={handleStudentsChange} />
      </label>

      <div style={{ marginTop: 8 }}>
        선택된 파일: {studentsFile ? studentsFile.name : "(없음)"}
      </div>

      {error && <div style={{ marginTop: 12, color: "crimson" }}>에러: {error}</div>}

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

      <div style={{ marginTop: 12 }}>
        변환된 학생 수: {students.length}명
      </div>

      <label style={{ display: "block", marginTop: 12 }}>
        금지그룹 데이터(xlsx):
        <input
          type="file"
          accept=".xlsx"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0] ?? null;
            setConstraintsFile(f);
            setBannedGroups([]);
            setConstraintsErrors([]);
            setConstraintsWarnings([]);
            e.currentTarget.value = "";
          }}
        />
      </label>

      <div style={{ marginTop: 8 }}>
        선택된 파일: {constraintsFile ? constraintsFile.name : "(없음)"}
      </div>

      <h3 style={{ marginTop: 20 }}>금지그룹 파싱 결과</h3>

      {constraintsErrors.length > 0 && (
        <div style={{ color: "crimson" }}>
          <h4>금지그룹 오류(수정 필요)</h4>
          <ul>
            {constraintsErrors.slice(0, 20).map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </div>
      )}

      {constraintsWarnings.length > 0 && (
        <div style={{ color: "#8a6d3b" }}>
          <h4>금지그룹 경고</h4>
          <ul>
            {constraintsWarnings.slice(0, 20).map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </div>
      )}

      <div>읽힌 금지그룹 수: {bannedGroups.length}</div>
      <div>예시(상위 3개): {JSON.stringify(bannedGroups.slice(0, 3))}</div>

      <div style={{ marginTop: 12 }}>
  <button
    disabled={students.length === 0}
    onClick={async () => {
      try {
        setSolveError(null);

        // 요구사항: 성별 미분류는 자동배치 제외
        const eligible = students.filter((s) => s.gender !== "U");

        const res = await fetch("http://127.0.0.1:8000/solve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            students: eligible,
            bannedGroups,
            classes: ["A", "B", "C", "D", "E", "F"],
          }),
        });

        if (!res.ok) {
          setSolveError(`서버 오류: ${res.status}`);
          return;
        }

        const data = await res.json();
        setAssignment(data.assignment);
      } catch (e) {
        setSolveError(e instanceof Error ? e.message : String(e));
      }
    }}
  >
    자동배치(임시)
  </button>

  {solveError && (
    <div style={{ marginTop: 8, color: "crimson" }}>solve 에러: {solveError}</div>
  )}

  <div style={{ marginTop: 8 }}>
    배정 결과 예시: {JSON.stringify(Object.entries(assignment).slice(0, 5))}
  </div>
</div>

      <h3 style={{ marginTop: 20 }}>내부 변환 미리보기(상위 5명)</h3>
      <table style={{ borderCollapse: "collapse", width: "100%", maxWidth: 900 }}>
        <thead>
          <tr>
            {["id", "currentClass", "currentNo", "name", "gender", "grade", "note"].map((h) => (
              <th key={h} style={{ border: "1px solid #ccc", padding: 8, textAlign: "left" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {students.slice(0, 5).map((s) => (
            <tr key={s.id}>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.id}</td>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.currentClass}</td>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.currentNo}</td>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.name}</td>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.gender}</td>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.grade}</td>
              <td style={{ border: "1px solid #ccc", padding: 8 }}>{s.note}</td>
            </tr>
          ))}
          {students.length === 0 && (
            <tr>
              <td colSpan={7} style={{ border: "1px solid #ccc", padding: 8 }}>
                (업로드 후 변환 결과가 여기에 표시됩니다)
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
    
  );
}
