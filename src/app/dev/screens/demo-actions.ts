"use server";

import type { CurationState, IssueAnswer, IssueUpload } from "@/lib/seed/actions";

// Stand-ins for the curation queue's actions on /dev/screens: they answer as
// the real ones would and change nothing. (A Server Action is the only kind
// of function a server page may hand to a client component.)
export async function demoApprove(): Promise<CurationState> {
  return { done: "Approved, with 4 pictures." };
}
export async function demoReject(): Promise<CurationState> {
  return { done: "Rejected." };
}
export async function demoSave(): Promise<CurationState> {
  return { done: "Saved." };
}
export async function demoFetchPictures(): Promise<CurationState> {
  return { done: "5 pictures from that page." };
}
export async function demoFetchLogo(): Promise<CurationState> {
  return { done: "Logo saved." };
}
export async function demoFillLogos(): Promise<CurationState> {
  return { done: "Filled 1 logo. 1 still needs the brand's site, below each product." };
}
export async function demoRefetchAll(): Promise<CurationState> {
  return { done: "1 product got more pictures. 1 product left as it was; try another page below each one." };
}
export async function demoSetting(_profile: string, whole: boolean): Promise<CurationState> {
  return { done: whole ? "New approvals publish the whole passage." : "New approvals publish the short quote." };
}
export async function demoApplyAll(_: CurationState, form: FormData): Promise<CurationState> {
  return { done: form.get("show") === "short" ? "1 review now shows the short quote." : "1 review now shows the whole passage. 1 review left as it was." };
}
export async function demoStore(_profile: string, issues: IssueUpload[]): Promise<IssueAnswer[]> {
  return issues.map((issue, i) => ({ externalId: issue.externalId, stored: true, sections: issue.sections.length, passages: i === 0 ? 1 : 0 }));
}
export async function demoFinish(): Promise<void> {}
