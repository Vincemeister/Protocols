"use server";

import type { DealAnswer } from "@/lib/deals/actions";
import type { LinkReply } from "@/lib/links/actions";
import type { PictureAnswer } from "@/lib/seed/picture-answer";
import type { BrandAnswer } from "@/lib/brands/actions";
import type { ApproveAnswer, ApproveItem, CurationState, IssueAnswer, IssueUpload } from "@/lib/seed/actions";

// Stand-ins for the curation queue's actions on /dev/screens: they answer as
// the real ones would and change nothing. (A Server Action is the only kind
// of function a server page may hand to a client component.)
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
export async function demoApprove(items: ApproveItem[]): Promise<ApproveAnswer[]> {
  await wait(400);
  return items.map((i) => ({ candidate: i.candidate, product: `made-${i.candidate}` }));
}
export async function demoFetchOne(product: string): Promise<PictureAnswer> {
  await wait(500);
  return product.endsWith("3") ? { found: 0, why: "refused" } : { found: 5 };
}
export async function demoAnswer(): Promise<{ done: string }> {
  return { done: "Answered." };
}
export async function demoReject(): Promise<CurationState> {
  return { done: "Rejected." };
}
export async function demoRestore(): Promise<CurationState> {
  return { done: "Waiting again." };
}
export async function demoMove(): Promise<CurationState> {
  return { error: "Nothing moves here: these products are made up." };
}
export async function demoTakeBack(): Promise<CurationState> {
  return { done: "Back in Waiting." };
}
export async function demoSetPublic(): Promise<CurationState> {
  return { done: "Shown." };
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
export async function demoBrandLogo(_brand: string, url: string): Promise<BrandAnswer> {
  await new Promise((done) => setTimeout(done, 600));
  return url.includes("nologo") ? { error: "No logo could be found on that page. Try the brand's home page." } : { done: "Logo saved.", logo: "/demo/logos/symbol.svg" };
}
export async function demoBadge(): Promise<BrandAnswer> {
  return { done: "Saved." };
}
export async function demoRemoveLogo(): Promise<BrandAnswer> {
  return { done: "Logo removed.", logo: null };
}
export async function demoSetOrder(): Promise<CurationState> {
  return { done: "Order saved." };
}
export async function demoStore(_profile: string, issues: IssueUpload[]): Promise<IssueAnswer[]> {
  return issues.map((issue, i) => ({ externalId: issue.externalId, stored: true, sections: issue.sections.length, reviews: i === 0 ? 1 : 0 }));
}
export async function demoFinish(): Promise<void> {}
export async function demoDeal(_state: DealAnswer, form: FormData): Promise<DealAnswer> {
  const decision = form.get("decision");
  return { done: decision === "save" ? "saved" : decision === "undo" ? "put back" : "taken down" };
}
export async function demoLink(_state: LinkReply, form: FormData): Promise<LinkReply> {
  await wait(300);
  return form.get("decision") === "save" && !form.get("link") ? { error: "Enter the address of a page, like shop.com/product." } : null;
}
