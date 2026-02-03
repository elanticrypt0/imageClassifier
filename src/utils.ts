
import fs from 'fs';
import path from 'path';
import { type QualityLevel } from './classifier';

export function setupDirectories(basePath: string): Record<QualityLevel, string> {
    const qualityLevels: QualityLevel[] = ['Super', 'High', 'Medium', 'Lower'];
    const createdDirs: Partial<Record<QualityLevel, string>> = {};

    for (const level of qualityLevels) {
        const dirPath = path.join(basePath, 'images_classified', level);
        fs.mkdirSync(dirPath, { recursive: true });
        createdDirs[level] = dirPath;
    }

    return createdDirs as Record<QualityLevel, string>;
}
