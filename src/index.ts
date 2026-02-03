
import { Command } from 'commander';
import path from 'path';
import fs from 'fs';
import { setupDirectories } from './utils';
import { Orchestrator } from './orchestrator';
import { ClassificationDatabase } from './database';
import { type ImageProfile, type QualityLevel } from './classifier';
import consola from 'consola';
import { stringify } from 'csv-stringify/sync';

const program = new Command();

program
    .name('bun-image-classifier')
    .description('Classify images by quality using computer vision metrics')
    .argument('<input_dir>', 'Directory containing images to process')
    .option('-o, --output_dir <path>', 'Base directory for output folders')
    .option('--mode <mode>', 'File operation mode: "move" or "copy"', 'move')
    .option('--dry-run', 'Preview classification without moving/copying files', false)
    .option('-v, --verbose', 'Enable verbose logging', false)
    .option('--export-csv <file>', 'Export image metrics to CSV file')
    .option('-w, --workers <number>', 'Number of worker processes', '1')
    .option('--profile <type>', 'Image profile (photo, graphic, document, auto)', 'photo')
    .option('--disable-tracking', 'Disable database tracking', false)
    .option('--db-path <path>', 'Custom database path')
    .action(async (inputDir, options) => {
        const start = Date.now();

        const inputPath = path.resolve(inputDir);
        if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isDirectory()) {
            consola.error(`Input directory does not exist: ${inputDir}`);
            process.exit(1);
        }

        const outputDir = options.outputDir ? path.resolve(options.outputDir) : inputPath;
        const mode = options.mode;
        const dryRun = options.dryRun;
        const workerCount = parseInt(options.workers, 10);
        const profile = options.profile as ImageProfile;
        const enableTracking = !options.disableTracking;

        consola.info(`Processing images from: ${inputPath}`);
        consola.info(`Output will be saved to: ${outputDir}`);
        consola.info(`Mode: ${mode}`);
        consola.info(`Profile: ${profile}`);

        if (dryRun) consola.info('DRY RUN MODE - No files will be modified');

        // Setup 
        let outputDirs: Record<QualityLevel, string>;
        if (!dryRun) {
            outputDirs = setupDirectories(outputDir);
        } else {
            outputDirs = {
                Super: path.join(outputDir, 'images_classified', 'Super'),
                High: path.join(outputDir, 'images_classified', 'High'),
                Medium: path.join(outputDir, 'images_classified', 'Medium'),
                Lower: path.join(outputDir, 'images_classified', 'Lower'),
            };
        }

        // Database
        let db: ClassificationDatabase | null = null;
        if (enableTracking && !dryRun) {
            db = new ClassificationDatabase(options.dbPath);
            consola.success('Database tracking enabled');
        }

        // Scan files
        const supportedExts = ['.jpg', '.jpeg', '.png', '.tiff', '.webp', '.bmp'];
        const files = fs.readdirSync(inputPath)
            .filter(f => supportedExts.includes(path.extname(f).toLowerCase()))
            .map(f => path.join(inputPath, f));

        if (files.length === 0) {
            consola.warn(`No images found in ${inputDir}`);
            process.exit(0);
        }

        consola.info(`Found ${files.length} images to process`);

        // Orchestrate
        const orchestrator = new Orchestrator(workerCount, profile, dryRun);
        consola.start('Processing images...');

        const { results, stats } = await orchestrator.processImages(files, (completed, total) => {
            // Optional: progress bar could go here
        });

        // Process results
        const csvData: any[] = [];

        for (const res of results) {
            if (res.error || !res.metrics || !res.qualityClass) {
                consola.error(`Error processing ${path.basename(res.filePath)}: ${res.error}`);
                continue;
            }

            const qualityClass = res.qualityClass as QualityLevel;
            const destPath = path.join(outputDirs[qualityClass], path.basename(res.filePath));

            // CSV
            if (options.exportCsv) {
                csvData.push({
                    filename: path.basename(res.filePath),
                    quality_class: qualityClass,
                    ...res.metrics
                });
            }

            // DB
            if (db) {
                db.recordClassification(
                    path.basename(res.filePath),
                    res.metrics,
                    qualityClass,
                    res.qualityScore,
                    profile,
                    res.filePath
                );
            }

            // Move/Copy
            if (!dryRun) {
                try {
                    if (mode === 'copy') {
                        fs.copyFileSync(res.filePath, destPath);
                    } else {
                        fs.renameSync(res.filePath, destPath);
                    }
                } catch (e: any) {
                    consola.error(`Failed to move/copy ${path.basename(res.filePath)}: ${e.message}`);
                    stats.Errors++;
                }
            } else {
                consola.log(`[DRY RUN] ${mode} ${path.basename(res.filePath)} -> ${qualityClass}`);
            }
        }

        // Export CSV
        if (options.exportCsv && csvData.length > 0) {
            fs.writeFileSync(options.exportCsv, stringify(csvData, { header: true }));
            consola.success(`Metrics exported to ${options.exportCsv}`);
        }

        // Summary
        const duration = (Date.now() - start) / 1000;
        consola.success(`Processing complete in ${duration.toFixed(2)}s`);
        consola.info(`Super: ${stats.Super}`);
        consola.info(`High: ${stats.High}`);
        consola.info(`Medium: ${stats.Medium}`);
        consola.info(`Lower: ${stats.Lower}`);
        consola.info(`Errors: ${stats.Errors}`);

        if (db) db.close();
    });

program.parse();
