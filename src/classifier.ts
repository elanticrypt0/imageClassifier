
import { type ImageMetrics } from './metrics';

export type QualityLevel = 'Super' | 'High' | 'Medium' | 'Lower';
export type ImageProfile = 'photo' | 'graphic' | 'document' | 'auto';

export class QualityThresholds {
    // Resolution thresholds (in pixels)
    static readonly SUPER_RES = 4_000_000;  // ~4MP
    static readonly HIGH_RES = 2_000_000;   // ~2MP
    static readonly MEDIUM_RES = 1_000_000; // ~1MP

    // Sharpness thresholds
    static readonly SUPER_SHARPNESS = 500;
    static readonly HIGH_SHARPNESS = 300;
    static readonly MEDIUM_SHARPNESS = 100;

    // Edge density thresholds
    static readonly SUPER_EDGE = 0.08;
    static readonly HIGH_EDGE = 0.05;
    static readonly MEDIUM_EDGE = 0.02;

    // Contrast thresholds
    static readonly SUPER_CONTRAST = 50;
    static readonly HIGH_CONTRAST = 30;
    static readonly MEDIUM_CONTRAST = 15;

    // Noise thresholds (lower is better)
    static readonly LOW_NOISE = 5;
    static readonly MEDIUM_NOISE = 15;
    static readonly HIGH_NOISE = 30;

    // Blur thresholds (higher is better)
    static readonly SHARP_BLUR = 100;
    static readonly MEDIUM_BLUR = 50;
    static readonly SOFT_BLUR = 20;

    // Blockiness thresholds (lower is better)
    static readonly LOW_BLOCKINESS = 2;
    static readonly MEDIUM_BLOCKINESS = 5;
    static readonly HIGH_BLOCKINESS = 10;
}

export const ImageProfileWeights = {
    PHOTO: {
        resolution: 0.30,
        sharpness: 0.15,
        edge_density: 0.08,
        contrast: 0.08,
        noise_level: 0.22,
        blur_score: 0.12,
        blockiness: 0.03,
        saturation: 0.01,
        color_balance: 0.01,
    },
    GRAPHIC: {
        resolution: 0.35,
        sharpness: 0.20,
        edge_density: 0.15,
        contrast: 0.10,
        noise_level: 0.10,
        blur_score: 0.05,
        blockiness: 0.03,
        saturation: 0.01,
        color_balance: 0.01,
    },
    DOCUMENT: {
        resolution: 0.25,
        sharpness: 0.25,
        edge_density: 0.15,
        contrast: 0.20,
        noise_level: 0.10,
        blur_score: 0.03,
        blockiness: 0.01,
        saturation: 0.005,
        color_balance: 0.005,
    }
};

export function detectImageProfile(metrics: ImageMetrics): ImageProfile {
    // High saturation + moderate edges = likely photo
    if (metrics.saturation > 100 && metrics.edge_density < 0.1) {
        return 'photo';
    }

    // High edge density + low color variance = likely graphic/logo
    if (metrics.edge_density > 0.1 && metrics.color_variance < 30) {
        return 'graphic';
    }

    // High contrast + low saturation = likely document
    if (metrics.contrast > 40 && metrics.saturation < 50) {
        return 'document';
    }

    return 'photo';
}

export function calculateQualityScoreAdaptive(
    metrics: ImageMetrics,
    profile: ImageProfile = 'auto'
): number {
    if (profile === 'auto') {
        profile = detectImageProfile(metrics);
    }

    let weights = ImageProfileWeights.PHOTO;
    if (profile === 'graphic') weights = ImageProfileWeights.GRAPHIC;
    if (profile === 'document') weights = ImageProfileWeights.DOCUMENT;

    let score = 0.0;

    // Resolution
    let resScore = 25;
    if (metrics.resolution >= QualityThresholds.SUPER_RES) resScore = 100;
    else if (metrics.resolution >= QualityThresholds.HIGH_RES) resScore = 75;
    else if (metrics.resolution >= QualityThresholds.MEDIUM_RES) resScore = 50;
    score += resScore * weights.resolution;

    // Sharpness
    let sharpScore = 10;
    if (metrics.sharpness >= QualityThresholds.SUPER_SHARPNESS) sharpScore = 100;
    else if (metrics.sharpness >= QualityThresholds.HIGH_SHARPNESS) sharpScore = 70;
    else if (metrics.sharpness >= QualityThresholds.MEDIUM_SHARPNESS) sharpScore = 40;
    score += sharpScore * weights.sharpness;

    // Edge Density
    let edgeScore = 10;
    if (metrics.edge_density >= QualityThresholds.SUPER_EDGE) edgeScore = 100;
    else if (metrics.edge_density >= QualityThresholds.HIGH_EDGE) edgeScore = 65;
    else if (metrics.edge_density >= QualityThresholds.MEDIUM_EDGE) edgeScore = 35;
    score += edgeScore * weights.edge_density;

    // Contrast
    let contrastScore = 10;
    if (metrics.contrast >= QualityThresholds.SUPER_CONTRAST) contrastScore = 100;
    else if (metrics.contrast >= QualityThresholds.HIGH_CONTRAST) contrastScore = 70;
    else if (metrics.contrast >= QualityThresholds.MEDIUM_CONTRAST) contrastScore = 40;
    score += contrastScore * weights.contrast;

    // Noise (Lower is better)
    const noise = metrics.noise_level ?? 999;
    let noiseScore = 5;
    if (noise <= QualityThresholds.LOW_NOISE) noiseScore = 100;
    else if (noise <= QualityThresholds.MEDIUM_NOISE) noiseScore = 60;
    else if (noise <= QualityThresholds.HIGH_NOISE) noiseScore = 30;
    score += noiseScore * weights.noise_level;

    // Blur (Higher is better)
    const blur = metrics.blur_score ?? 0;
    let blurScore = 5;
    if (blur >= QualityThresholds.SHARP_BLUR) blurScore = 100;
    else if (blur >= QualityThresholds.MEDIUM_BLUR) blurScore = 60;
    else if (blur >= QualityThresholds.SOFT_BLUR) blurScore = 30;
    score += blurScore * weights.blur_score;

    // Blockiness (Lower is better)
    const block = metrics.blockiness ?? 999;
    let blockScore = 5;
    if (block <= QualityThresholds.LOW_BLOCKINESS) blockScore = 100;
    else if (block <= QualityThresholds.MEDIUM_BLOCKINESS) blockScore = 60;
    else if (block <= QualityThresholds.HIGH_BLOCKINESS) blockScore = 30;
    score += blockScore * weights.blockiness;

    // Color Quality
    const satScore = Math.min(metrics.saturation / 255 * 100, 100);
    score += satScore * weights.saturation;

    // Balance (metrics already inverted? Python says 100 - imbalance. My metric provided 100-imbalance)
    const balanceScore = metrics.color_balance;
    score += balanceScore * weights.color_balance;

    return Math.round(score);
}

export function classifyImageQuality(
    metrics: ImageMetrics | null,
    profile: ImageProfile = 'photo'
): QualityLevel {
    if (!metrics) return 'Lower';

    const score = calculateQualityScoreAdaptive(metrics, profile);

    if (score >= 80) return 'Super';
    if (score >= 60) return 'High';
    if (score >= 40) return 'Medium';
    return 'Lower';
}
