"use server";

import type { CurationState } from "@/lib/seed/actions";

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
