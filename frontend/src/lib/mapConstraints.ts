export type MapResult<T> = {
  data: T;            
  warnings: string[];
  errors: string[];
};


const pad2 = (n: number) => String(n).padStart(2, "0");

const toStr = (v: unknown): string => (v == null ? "" : String(v)).trim();

/**
 * 허용 입력 예:
 * - "0102"
 * - "1-2" / "1 - 2"
 * - "1반 2번"  (이건 일단 미지원: 필요하면 규칙 추가)
 */
export function normalizeStudentId(raw: unknown): string | null {
  const s = toStr(raw);
  if (!s) return null;

  // "0102" 같은 순수 숫자 4자리
  if (/^\d{4}$/.test(s)) return s;

  // "1-2" 형태
  const m = s.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (m) {
    const cls = Number(m[1]);
    const no = Number(m[2]);
    if (Number.isFinite(cls) && Number.isFinite(no)) {
      return `${pad2(cls)}${pad2(no)}`;
    }
  }

  return null;
}

export function mapConstraintsAoA(
  aoa: unknown[][],
  validIds: Set<string>
): MapResult<string[][]> {
  const warnings: string[] = [];
  const errors: string[] = [];
  const groups: string[][] = [];

  aoa.forEach((row, idx) => {
    const rowNo = idx + 1;

    // 한 행의 셀들을 id로 정규화
    const ids = row
      .map(normalizeStudentId)
      .filter((x): x is string => x !== null);

    // 빈 줄 스킵
    if (ids.length === 0) return;

    // 최대 6명 제한(사용자가 지키기로 했지만, 방어적으로 체크)
    if (ids.length > 6) {
      errors.push(`${rowNo}행: 금지그룹 인원이 ${ids.length}명(최대 6명 초과)`);
      return;
    }

    // 그룹 내 중복 제거/검사
    const uniq = Array.from(new Set(ids));
    if (uniq.length !== ids.length) {
      warnings.push(`${rowNo}행: 그룹 내 중복 ID가 있어 중복을 제거했습니다`);
    }

    // 학생 목록과 교차검증
    const unknown = uniq.filter((id) => !validIds.has(id));
    if (unknown.length > 0) {
      errors.push(`${rowNo}행: 학생 목록에 없는 ID 참조: ${unknown.join(", ")}`);
      return;
    }

    groups.push(uniq);
  });

  return { data: groups, warnings, errors };
}
