export type Gender = "M" | "F" | "U";
export type Grade = "A" | "B" | "C" | "D" | "U";

export interface Student {
  id: string;          // 예: "0102" (반2자리+번호2자리)
  currentClass: number;
  currentNo: number;
  name: string;        // 성명(이름만)
  gender: Gender;
  grade: Grade;
  note: string;        // 비고
}

export type StudentRow = {
  반?: number | string;
  번호?: number | string;
  성명?: string;
  성별?: string;
  등급?: string;
  비고?: string;
};
