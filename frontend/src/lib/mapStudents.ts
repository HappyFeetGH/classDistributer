import type { Grade, Gender, Student, StudentRow } from "../types/student";

export type MapResult<T> = {
  data: T[];
  warnings: string[];
  errors: string[];
};

const pad2 = (n: number) => String(n).padStart(2, "0");

const toInt = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string") {
    const s = v.trim();
    if (s.length === 0) return null;
    const n = Number(s);
    if (Number.isFinite(n)) return Math.trunc(n);
  }
  return null;
};

const toStr = (v: unknown): string => (v == null ? "" : String(v)).trim();

const mapGender = (v: unknown): Gender => {
  const s = toStr(v);
  if (s === "남") return "M";
  if (s === "여") return "F";
  return "U"; // 미분류/빈칸/기타
};

const mapGrade = (v: unknown): Grade => {
  const s = toStr(v).toUpperCase();
  if (s === "A" || s === "B" || s === "C" || s === "D") return s;
  return "U";
};

export function mapStudents(rows: StudentRow[]): MapResult<Student> {
  const warnings: string[] = [];
  const errors: string[] = [];
  const out: Student[] = [];

  const idSet = new Set<string>();

  rows.forEach((r, idx) => {
    const rowNo = idx + 2; // 엑셀에서 1행이 헤더라고 가정 → 데이터는 2행부터

    const cls = toInt(r.반);
    const no = toInt(r.번호);
    const name = toStr(r.성명);
    const gender = mapGender(r.성별);
    const grade = mapGrade(r.등급);
    const note = toStr(r.비고);

    // 필수값 체크(반/번호/성명)
    if (cls == null) errors.push(`${rowNo}행: '반'이 비어있거나 숫자가 아님`);
    if (no == null) errors.push(`${rowNo}행: '번호'가 비어있거나 숫자가 아님`);
    if (!name) errors.push(`${rowNo}행: '성명'이 비어있음`);

    if (cls == null || no == null || !name) return;

    const id = `${pad2(cls)}${pad2(no)}`;
    if (idSet.has(id)) errors.push(`${rowNo}행: 내부 ID 중복(${id})`);
    idSet.add(id);

    if (gender === "U") warnings.push(`${rowNo}행(${id} ${name}): 성별 미분류 → 자동배치 제외 대상`);
    if (grade === "U") warnings.push(`${rowNo}행(${id} ${name}): 등급 미분류`);

    out.push({
      id,
      currentClass: cls,
      currentNo: no,
      name,
      gender,
      grade,
      note,
    });
  });

  return { data: out, warnings, errors };
}
