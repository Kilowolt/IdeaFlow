import fs from 'fs';
import path from 'path';
import type { EssayProject, ResearchSummary, ResearchTrialRecord } from '../types.ts';
import { SEED_PROJECTS, SEED_RESEARCH_TRIALS } from './seedData.ts';

interface IdeaFlowStoreData {
  projects: EssayProject[];
  trials: ResearchTrialRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'ideaflow-store.json');

function ensureStoreFile(): IdeaFlowStoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: IdeaFlowStoreData = {
      projects: SEED_PROJECTS,
      trials: SEED_RESEARCH_TRIALS,
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<IdeaFlowStoreData>;
    return {
      projects: Array.isArray(parsed.projects) && parsed.projects.length > 0 ? parsed.projects : SEED_PROJECTS,
      trials: Array.isArray(parsed.trials) && parsed.trials.length > 0 ? parsed.trials : SEED_RESEARCH_TRIALS,
    };
  } catch {
    const fallback: IdeaFlowStoreData = {
      projects: SEED_PROJECTS,
      trials: SEED_RESEARCH_TRIALS,
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

export function readStore(): IdeaFlowStoreData {
  return ensureStoreFile();
}

export function writeStore(data: IdeaFlowStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = path.resolve(DATA_DIR, `ideaflow-store.${Date.now()}.tmp.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function mean(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Number((nums.reduce((acc, v) => acc + v, 0) / nums.length).toFixed(1));
}

export function computeResearchSummary(trials: ResearchTrialRecord[]): ResearchSummary {
  const treatment = trials.filter((t) => t.cohort === 'treatment');
  const control = trials.filter((t) => t.cohort === 'control');

  return {
    trials,
    treatmentStats: {
      n: treatment.length,
      meanPre: mean(treatment.map((t) => t.preScore)),
      meanPost: mean(treatment.map((t) => t.postScore)),
      meanGain: mean(treatment.map((t) => t.postScore - t.preScore)),
      meanIndependentRevisions: mean(treatment.map((t) => t.independentRevisions)),
      meanCounterargumentScore: mean(treatment.map((t) => t.counterargumentScore)),
      meanAuthorshipPercent: mean(treatment.map((t) => t.studentAuthoredPercent)),
    },
    controlStats: {
      n: control.length,
      meanPre: mean(control.map((t) => t.preScore)),
      meanPost: mean(control.map((t) => t.postScore)),
      meanGain: mean(control.map((t) => t.postScore - t.preScore)),
      meanIndependentRevisions: mean(control.map((t) => t.independentRevisions)),
      meanCounterargumentScore: mean(control.map((t) => t.counterargumentScore)),
      meanAuthorshipPercent: mean(control.map((t) => t.studentAuthoredPercent)),
    },
  };
}
