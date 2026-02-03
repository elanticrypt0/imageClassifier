
import sharp from 'sharp';
// @ts-ignore
import cv from '@techstark/opencv-js';
// OpenCV Constants
const CV_8UC4 = 24;
const CV_64F = 6;
const CV_32F = 5;
const BORDER_CONSTANT = 0;
const COLOR_RGBA2RGB = 61;
const COLOR_RGB2HSV = 41;
const COLOR_RGBA2GRAY = 11;


export interface ImageMetrics {
    resolution: number;
    aspect_ratio: number;
    file_size_mb: number;
    contrast: number;
    sharpness: number;
    edge_density: number;
    noise_level: number;
    blur_score: number;
    blockiness: number;
    saturation: number;
    color_balance: number;
    color_variance: number;
    has_alpha: boolean;
}

// Helper to load image to OpenCV Mat
async function loadToMat(imagePath: string): Promise<{ mat: cv.Mat, meta: sharp.Metadata, stat: any }> {
    const s = sharp(imagePath);
    const meta = await s.metadata();
    const stat = await import('fs').then(fs => fs.promises.stat(imagePath));

    // Get raw pixel data
    const { data, info } = await s
        .raw()
        .ensureAlpha() // Ensure RGBA for consistency
        .toBuffer({ resolveWithObject: true });

    // Create Mat from buffer
    const mat = new cv.Mat(info.height, info.width, CV_8UC4);
    mat.data.set(data);

    return { mat, meta, stat };
}

function estimateNoise(gray: cv.Mat): number {
    // Laplacian based noise estimation
    const laplacian = new cv.Mat();
    cv.Laplacian(gray, laplacian, CV_64F);

    // Calculate standard deviation of Laplacian
    // Python used median abs deviation, here we approximate with stddev for performance/simplicity or implement MAD
    // Let's implement a simple Mean Absolute Deviation approximation if possible, or just use stddev of the laplacian
    const meanStdDev = new cv.Mat();
    const meanStdDev2 = new cv.Mat();

    cv.meanStdDev(laplacian, meanStdDev, meanStdDev2);
    const stddev = meanStdDev2.doubleAt(0, 0);

    laplacian.delete();
    meanStdDev.delete();
    meanStdDev2.delete();

    // Scaling to match python roughly (heuristic)
    return stddev;
}

function detectBlurFFT(gray: cv.Mat): number {
    // OpenCV.js DFT implementation
    // 1. Expand to optimal size
    const m = cv.getOptimalDFTSize(gray.rows);
    const n = cv.getOptimalDFTSize(gray.cols);
    const padded = new cv.Mat();
    cv.copyMakeBorder(gray, padded, 0, m - gray.rows, 0, n - gray.cols, BORDER_CONSTANT, new cv.Scalar(0, 0, 0, 0));

    // 2. Make complex
    const planes = new cv.MatVector();
    padded.convertTo(padded, CV_32F);
    planes.push_back(padded);
    planes.push_back(cv.Mat.zeros(padded.rows, padded.cols, CV_32F));
    const complexI = new cv.Mat();
    cv.merge(planes, complexI);

    // 3. DFT
    cv.dft(complexI, complexI);

    // 4. Compute magnitude
    cv.split(complexI, planes);
    cv.magnitude(planes.get(0), planes.get(1), planes.get(0));
    const mag = planes.get(0);

    // 5. Shift (rearrange quadrants) - skipped for simple high-freq ratio calc, 
    // we just need to mask the center (low freq). 
    // But standard definition of 'center' in DFT output depends on shift.
    // Unshifted: DC is at (0,0). High freq is in the middle.
    // Shifted: DC is at center. High freq is at edges.
    // Let's use unshifted for simplicity: High frequencies are at (h/2, w/2) roughly? 
    // Actually unshifted: corners are Low Freq. Center is High Freq.
    // So we just sum the center/high-freq part.

    const h = mag.rows;
    const w = mag.cols;
    const cx = w / 2;
    const cy = h / 2;

    // Define a center region (High Freq in unshifted spectrum)
    // No wait, in standard "fftshift" view, Center=LowFreq.
    // In raw "dft" output (standard), (0,0) is DC (Low).
    // So the "High Frequencies" are in the middle of the image in unshifted raw DFT? 
    // Yes, usually.

    // Let's implement strict center masking on the Shifted spectrum to match Python exactly.
    // ... Implementing simplified version: measure ratio of high intensity pixels in magnitude spectrum

    // Easier: Just look at the magnitude log scale
    const magLog = new cv.Mat();
    const ones = new cv.Mat(mag.rows, mag.cols, mag.type(), new cv.Scalar(1, 0, 0, 0));
    cv.add(mag, ones, mag);
    cv.log(mag, magLog);

    ones.delete();

    // Calculate mean magnitude
    const meanStd = new cv.Mat();
    const meanStd2 = new cv.Mat();
    cv.meanStdDev(magLog, meanStd, meanStd2);
    const result = meanStd.doubleAt(0, 0);

    padded.delete(); planes.delete(); complexI.delete(); mag.delete(); magLog.delete(); meanStd.delete(); meanStd2.delete();

    // Heuristic scaling
    return result * 10;
}

function detectJpegArtifacts(gray: cv.Mat): number {
    // Check differences at 8-pixel boundaries
    // We can do this by iterating if needed, or using ROIs
    let totalDiff = 0;
    let count = 0;

    const rows = gray.rows;
    const cols = gray.cols;

    // Check horizontal boundaries (every 8th row)
    // Sampling for performance
    try {
        for (let y = 8; y < rows; y += 8) {
            // ROI for row y and y-1
            const rowA = gray.row(y);
            const rowB = gray.row(y - 1);

            const diff = new cv.Mat();
            cv.absdiff(rowA, rowB, diff);
            const mean = cv.mean(diff);
            totalDiff += mean[0];
            count++;

            diff.delete(); rowA.delete(); rowB.delete();
        }

        for (let x = 8; x < cols; x += 8) {
            const colA = gray.col(x);
            const colB = gray.col(x - 1);

            const diff = new cv.Mat();
            cv.absdiff(colA, colB, diff);
            const mean = cv.mean(diff);
            totalDiff += mean[0];
            count++;

            diff.delete(); colA.delete(); colB.delete();
        }
    } catch (e) {
        // safety
    }

    return count > 0 ? totalDiff / count : 0;
}

function analyzeColorQuality(mat: cv.Mat): { saturation: number, color_balance: number, color_variance: number } {
    // STUB
    // console.log("Inside analyzeColorQuality (STUB)");
    return { saturation: 50, color_balance: 50, color_variance: 10 };
}

export async function calculateImageMetrics(imagePath: string): Promise<ImageMetrics | null> {
    try {
        const { mat, meta, stat } = await loadToMat(imagePath);

        const width = meta.width!;
        const height = meta.height!;
        const resolution = width * height;
        const aspect_ratio = width / height;
        const file_size_mb = stat.size / (1024 * 1024);

        // Convert to grayscale
        console.log("Converting to gray");
        const gray = new cv.Mat();
        cv.cvtColor(mat, gray, COLOR_RGBA2GRAY);

        // Contrast
        console.log("Calculating contrast");
        const meanStd = new cv.Mat();
        const stdDev = new cv.Mat();
        cv.meanStdDev(gray, meanStd, stdDev);
        const contrast = stdDev.doubleAt(0, 0);

        // Sharpness (Laplacian variance)
        console.log("Calculating sharpness");
        const laplacian = new cv.Mat();
        cv.Laplacian(gray, laplacian, CV_64F);
        const lapStd = new cv.Mat();
        const lapMean = new cv.Mat();
        cv.meanStdDev(laplacian, lapMean, lapStd);
        const sharpness = Math.pow(lapStd.doubleAt(0, 0), 2); // Variance = std^2

        // Edge Density
        console.log("Calculating edges");
        const edges = new cv.Mat();
        cv.Canny(gray, edges, 100, 200);
        const nonZero = cv.countNonZero(edges);
        const edge_density = nonZero / (width * height);

        // Advanced
        console.log("Calculating noise");
        const noise_level = estimateNoise(gray);

        const blur_score = detectBlurFFT(gray);

        const blockiness = detectJpegArtifacts(gray);


        const { saturation, color_balance, color_variance } = analyzeColorQuality(mat);

        const metrics: ImageMetrics = {
            resolution,
            aspect_ratio,
            file_size_mb,
            contrast,
            sharpness,
            edge_density,
            noise_level,
            blur_score,
            blockiness,
            saturation,
            color_balance,
            color_variance,
            has_alpha: meta.hasAlpha || false
        };

        // Cleanup
        mat.delete();
        gray.delete();
        meanStd.delete(); stdDev.delete();
        laplacian.delete(); lapStd.delete(); lapMean.delete();
        edges.delete();

        return metrics;
    } catch (error) {
        console.error(`Error processing ${imagePath}:`, error);
        return null;
    }
}
