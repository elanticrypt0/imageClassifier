
import { Database } from 'bun:sqlite';
import path from 'path';
import { type ImageMetrics } from './metrics';
import { type QualityLevel, type ImageProfile } from './classifier';
import { stringify } from 'csv-stringify/sync';
import fs from 'fs';

export class ClassificationDatabase {
    private db: Database;

    constructor(dbPath?: string) {
        if (!dbPath) {
            const home = process.env.HOME || process.env.USERPROFILE || '.';
            const dbDir = path.join(home, '.bun-image-classifier');
            fs.mkdirSync(dbDir, { recursive: true });
            dbPath = path.join(dbDir, 'data.db');
        }

        this.db = new Database(dbPath);
        this.initSchema();
    }

    private initSchema() {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS classifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                filename TEXT NOT NULL,
                file_path TEXT,
                file_size_mb REAL,

                -- Image metrics
                resolution INTEGER,
                aspect_ratio REAL,
                contrast REAL,
                sharpness REAL,
                edge_density REAL,
                noise_level REAL,
                blur_score REAL,
                blockiness REAL,
                saturation REAL,
                color_balance REAL,
                color_variance REAL,
                has_alpha INTEGER,

                -- Classification results
                profile TEXT NOT NULL,
                predicted_quality TEXT NOT NULL,
                quality_score INTEGER,

                -- Feedback
                actual_quality TEXT,
                user_feedback TEXT,
                feedback_timestamp TEXT,

                -- Metadata
                session_id TEXT,
                version TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_filename ON classifications(filename);
            CREATE INDEX IF NOT EXISTS idx_timestamp ON classifications(timestamp);
            CREATE INDEX IF NOT EXISTS idx_predicted_quality ON classifications(predicted_quality);
        `);
    }

    recordClassification(
        filename: string,
        metrics: ImageMetrics,
        predictedQuality: QualityLevel,
        qualityScore: number,
        profile: ImageProfile,
        filePath?: string,
        sessionId?: string,
        version: string = '1.0.0'
    ): number | bigint {
        const query = this.db.query(`
            INSERT INTO classifications (
                timestamp, filename, file_path, file_size_mb,
                resolution, aspect_ratio, contrast, sharpness, edge_density,
                noise_level, blur_score, blockiness, saturation,
                color_balance, color_variance, has_alpha,
                profile, predicted_quality, quality_score,
                session_id, version
            ) VALUES (
                $timestamp, $filename, $file_path, $file_size_mb,
                $resolution, $aspect_ratio, $contrast, $sharpness, $edge_density,
                $noise_level, $blur_score, $blockiness, $saturation,
                $color_balance, $color_variance, $has_alpha,
                $profile, $predicted_quality, $quality_score,
                $session_id, $version
            ) RETURNING id;
        `);

        const result = query.get({
            $timestamp: new Date().toISOString(),
            $filename: filename,
            $file_path: filePath || null,
            $file_size_mb: metrics.file_size_mb,
            $resolution: metrics.resolution,
            $aspect_ratio: metrics.aspect_ratio,
            $contrast: metrics.contrast,
            $sharpness: metrics.sharpness,
            $edge_density: metrics.edge_density,
            $noise_level: metrics.noise_level,
            $blur_score: metrics.blur_score,
            $blockiness: metrics.blockiness,
            $saturation: metrics.saturation,
            $color_balance: metrics.color_balance,
            $color_variance: metrics.color_variance,
            $has_alpha: metrics.has_alpha ? 1 : 0,
            $profile: profile,
            $predicted_quality: predictedQuality,
            $quality_score: qualityScore,
            $session_id: sessionId || null,
            $version: version
        }) as { id: number | bigint };

        return result.id;
    }

    getStatistics() {
        const total = (this.db.query('SELECT COUNT(*) as total FROM classifications').get() as any).total;

        const distQuery = this.db.query('SELECT predicted_quality, COUNT(*) as count FROM classifications GROUP BY predicted_quality');
        const distribution: Record<string, number> = {};
        for (const row of distQuery.all() as any[]) {
            distribution[row.predicted_quality] = row.count;
        }

        return { total, distribution };
    }

    exportForMl(outputPath: string) {
        const rows = this.db.query('SELECT * FROM classifications').all();
        if (rows.length === 0) return;

        const csvContent = stringify(rows, { header: true });
        fs.writeFileSync(outputPath, csvContent);
    }

    close() {
        this.db.close();
    }
}
