import "server-only";
import type { Job } from "@/lib/db/schema";
import type { JobHandler } from "./worker";

export const handlers: Record<string, JobHandler> = {};

export async function scheduleDailyWork(): Promise<void> {}

export async function onJobFailed(_job: Job, _message: string): Promise<void> {}
