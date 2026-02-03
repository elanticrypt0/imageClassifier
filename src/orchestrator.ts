

import path from 'path';
import { type ImageProfile } from './classifier';
import { type ImageMetrics } from './metrics';
import consola from 'consola';

interface ProcessingStats {
    Super: number;
    High: number;
    Medium: number;
    Lower: number;
    Errors: number;
    Skipped: number;
}

interface ProcessingResult {
    filePath: string;
    metrics: ImageMetrics | null;
    qualityClass: string | null;
    qualityScore: number;
    error?: string;
}

export class Orchestrator {
    private workers: Worker[] = [];
    private queue: string[] = [];
    private results: ProcessingResult[] = [];
    private activeWorkers = 0;
    private stats: ProcessingStats = { Super: 0, High: 0, Medium: 0, Lower: 0, Errors: 0, Skipped: 0 };
    private onProgress?: (completed: number, total: number) => void;
    private profile: ImageProfile;
    private dryRun: boolean;

    constructor(workerCount: number, profile: ImageProfile, dryRun: boolean) {
        this.profile = profile;
        this.dryRun = dryRun;

        // Initialize workers
        const workerPath = new URL('./worker.ts', import.meta.url).href;
        for (let i = 0; i < workerCount; i++) {
            const worker = new Worker(workerPath);
            worker.onmessage = (event) => this.handleWorkerMessage(i, event);
            this.workers.push(worker);
        }
    }

    public async processImages(filePaths: string[], onProgress?: (c: number, t: number) => void): Promise<{ results: ProcessingResult[], stats: ProcessingStats }> {
        this.queue = [...filePaths];
        this.onProgress = onProgress;
        this.results = [];
        const total = filePaths.length;

        // Start initial batch
        const initialBatch = Math.min(this.workers.length, this.queue.length);
        for (let i = 0; i < initialBatch; i++) {
            this.dispatchTask(i);
        }

        // Wait for completion
        return new Promise((resolve) => {
            const checkCompletion = setInterval(() => {
                if (this.queue.length === 0 && this.activeWorkers === 0) {
                    clearInterval(checkCompletion);
                    this.terminate();
                    resolve({ results: this.results, stats: this.stats });
                }
            }, 100);
        });
    }

    private dispatchTask(workerIndex: number) {
        if (this.queue.length === 0) return;

        const filePath = this.queue.shift()!;
        this.activeWorkers++;
        this.workers[workerIndex].postMessage({
            filePath,
            profile: this.profile,
            dryRun: this.dryRun
        });
    }

    private handleWorkerMessage(workerIndex: number, event: MessageEvent) {
        this.activeWorkers--;
        const data = event.data as ProcessingResult;
        this.results.push(data);

        if (data.error || !data.qualityClass) {
            this.stats.Errors++;
        } else {
            // Safe cast since we checked qualityClass is not null
            const quality = data.qualityClass as keyof Omit<ProcessingStats, 'Errors' | 'Skipped'>;
            if (this.stats[quality] !== undefined) {
                this.stats[quality]++;
            }
        }

        if (this.onProgress) {
            this.onProgress(this.results.length, this.results.length + this.queue.length + this.activeWorkers); // Just use results length usually
        }

        // Dispatch next
        this.dispatchTask(workerIndex);
    }

    private terminate() {
        for (const worker of this.workers) {
            worker.terminate();
        }
    }
}
