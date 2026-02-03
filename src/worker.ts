
import { calculateImageMetrics } from './metrics';
import { classifyImageQuality, calculateQualityScoreAdaptive, type ImageProfile } from './classifier';

// Define the message types
declare var self: Worker;

interface WorkerMessage {
    filePath: string;
    profile: ImageProfile;
    dryRun: boolean;
}

interface WorkerResult {
    filePath: string;
    metrics: any;
    qualityClass: string;
    qualityScore: number;
    error?: string;
}

self.onmessage = async (event: MessageEvent) => {
    const { filePath, profile, dryRun } = event.data as WorkerMessage;

    try {
        const metrics = await calculateImageMetrics(filePath);

        if (!metrics) {
            postMessage({
                filePath,
                error: 'Failed to calculate metrics'
            } as WorkerResult);
            return;
        }

        const qualityClass = classifyImageQuality(metrics, profile);
        const qualityScore = calculateQualityScoreAdaptive(metrics, profile);

        postMessage({
            filePath,
            metrics,
            qualityClass,
            qualityScore
        } as WorkerResult);

    } catch (error: any) {
        postMessage({
            filePath,
            error: error.message || String(error)
        } as WorkerResult);
    }
};
