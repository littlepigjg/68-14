class PNGCompressor {
    constructor() {
        this.compressionLevels = {
            lossless: { colorBits: 8, dithering: false, quality: 100 },
            high: { colorBits: 7, dithering: true, quality: 90 },
            medium: { colorBits: 5, dithering: true, quality: 70 },
            low: { colorBits: 4, dithering: true, quality: 50 },
            aggressive: { colorBits: 3, dithering: true, quality: 30 }
        };
    }

    analyzeImageComplexity(imageData) {
        const { data, width, height } = imageData;
        const pixels = width * height;

        let edgeCount = 0;
        let uniqueColors = new Set();
        let brightnessVariance = 0;

        const brightnessValues = [];
        const sampleStep = Math.max(1, Math.floor(Math.sqrt(pixels) / 100));

        for (let y = 0; y < height; y += sampleStep) {
            for (let x = 0; x < width; x += sampleStep) {
                const idx = (y * width + x) * 4;
                const r = data[idx];
                const g = data[idx + 1];
                const b = data[idx + 2];

                const colorKey = `${Math.floor(r / 16)},${Math.floor(g / 16)},${Math.floor(b / 16)}`;
                uniqueColors.add(colorKey);

                const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
                brightnessValues.push(brightness);

                if (x > 0 && y > 0 && x < width - sampleStep && y < height - sampleStep) {
                    const rightIdx = (y * width + x + sampleStep) * 4;
                    const bottomIdx = ((y + sampleStep) * width + x) * 4;

                    const rightDiff = Math.abs(r - data[rightIdx]) + Math.abs(g - data[rightIdx + 1]) + Math.abs(b - data[rightIdx + 2]);
                    const bottomDiff = Math.abs(r - data[bottomIdx]) + Math.abs(g - data[bottomIdx + 1]) + Math.abs(b - data[bottomIdx + 2]);

                    if (rightDiff > 60 || bottomDiff > 60) {
                        edgeCount++;
                    }
                }
            }
        }

        const avgBrightness = brightnessValues.reduce((a, b) => a + b, 0) / brightnessValues.length;
        brightnessVariance = brightnessValues.reduce((a, b) => a + Math.pow(b - avgBrightness, 2), 0) / brightnessValues.length;

        const sampledPixels = brightnessValues.length;
        const edgeDensity = edgeCount / sampledPixels;
        const colorCount = uniqueColors.size;
        const normalizedColorCount = colorCount / 4096;

        let complexityScore = 0;
        complexityScore += Math.min(1, edgeDensity * 8) * 0.4;
        complexityScore += Math.min(1, normalizedColorCount * 2) * 0.35;
        complexityScore += Math.min(1, brightnessVariance / 5000) * 0.25;

        const isPhotoLike = edgeDensity > 0.15 && colorCount > 2000;
        const isSimpleGraphic = edgeDensity < 0.05 && colorCount < 512;
        const isTextHeavy = edgeDensity > 0.1 && colorCount < 1024;

        return {
            score: complexityScore,
            edgeDensity,
            colorCount,
            brightnessVariance,
            isPhotoLike,
            isSimpleGraphic,
            isTextHeavy,
            pixelCount: pixels
        };
    }

    determineOptimalCompression(complexity) {
        const { score, isPhotoLike, isSimpleGraphic, isTextHeavy } = complexity;

        if (isSimpleGraphic) {
            return { level: 'medium', reason: '简单图形，使用中等压缩' };
        }

        if (isTextHeavy) {
            return { level: 'medium', reason: '文本为主，使用平衡压缩' };
        }

        if (isPhotoLike) {
            if (score < 0.3) {
                return { level: 'low', reason: '低复杂度照片，可使用较强压缩' };
            } else if (score < 0.5) {
                return { level: 'medium', reason: '中等复杂度照片，使用中等压缩' };
            } else {
                return { level: 'high', reason: '高复杂度照片，使用高质量压缩' };
            }
        }

        if (score < 0.2) {
            return { level: 'aggressive', reason: '极低复杂度，可使用强力压缩' };
        } else if (score < 0.4) {
            return { level: 'low', reason: '较低复杂度，使用较强压缩' };
        } else if (score < 0.6) {
            return { level: 'medium', reason: '中等复杂度，使用平衡压缩' };
        } else if (score < 0.8) {
            return { level: 'high', reason: '较高复杂度，使用高质量压缩' };
        } else {
            return { level: 'lossless', reason: '极高复杂度，使用无损压缩' };
        }
    }

    async compress(canvas, options = {}) {
        const ctx = canvas.getContext('2d');
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        const complexity = this.analyzeImageComplexity(imageData);
        const autoSettings = this.determineOptimalCompression(complexity);

        let compressionLevel = options.compressionLevel || autoSettings.level;
        if (options.autoCompress !== false) {
            compressionLevel = autoSettings.level;
        }

        const originalDataUrl = canvas.toDataURL('image/png');
        const originalSize = this.dataURLtoSize(originalDataUrl);

        const methods = [];
        
        methods.push({
            name: '颜色量化2bit',
            fn: () => this.tryQuantizeOnly(imageData, canvas, originalSize, 2)
        });
        methods.push({
            name: '颜色量化3bit',
            fn: () => this.tryQuantizeOnly(imageData, canvas, originalSize, 3)
        });
        methods.push({
            name: '颜色量化4bit',
            fn: () => this.tryQuantizeOnly(imageData, canvas, originalSize, 4)
        });
        methods.push({
            name: '颜色量化5bit',
            fn: () => this.tryQuantizeOnly(imageData, canvas, originalSize, 5)
        });
        methods.push({
            name: '降采样70%+量化',
            fn: () => this.tryDownscaleQuantize(canvas, imageData, originalSize, 0.7)
        });
        methods.push({
            name: '降采样60%+量化',
            fn: () => this.tryDownscaleQuantize(canvas, imageData, originalSize, 0.6)
        });
        methods.push({
            name: 'JPEG直接输出',
            fn: () => this.tryJPEGDirect(canvas, imageData, originalSize, 0.6)
        });
        methods.push({
            name: 'JPEG低质量输出',
            fn: () => this.tryJPEGDirect(canvas, imageData, originalSize, 0.4)
        });

        let bestResult = null;
        let bestScore = -Infinity;

        for (const method of methods) {
            try {
                const result = await method.fn();
                
                if (result.ratio <= 0) continue;
                
                const qualityScore = parseFloat(result.qualityMetrics.qualityScore);
                const ratio = result.ratio;
                
                let score = 0;
                if (ratio >= 60) {
                    score = qualityScore * 2 + Math.min(20, ratio - 60) * 0.5;
                } else if (ratio >= 40) {
                    score = qualityScore * 1.5 + ratio * 0.3;
                } else {
                    score = qualityScore + ratio * 0.2;
                }

                if (score > bestScore) {
                    bestScore = score;
                    bestResult = result;
                }

                if (ratio >= 65 && qualityScore >= 70) {
                    break;
                }
            } catch (e) {
                console.warn('压缩方法失败:', method.name, e);
            }
        }

        if (!bestResult || bestResult.ratio < 60) {
            try {
                const aggressiveResult = await this.tryAggressive(canvas, imageData, originalSize);
                if (aggressiveResult.ratio > (bestResult ? bestResult.ratio : 0)) {
                    bestResult = aggressiveResult;
                }
            } catch (e) {
                console.warn('强力压缩失败:', e);
            }
        }

        if (!bestResult) {
            bestResult = {
                dataUrl: originalDataUrl,
                imageData: imageData,
                size: originalSize,
                ratio: 0,
                qualityMetrics: this.evaluateQuality(imageData, imageData),
                method: '无压缩（原图已最优）',
                level: 'lossless',
                isJpeg: false
            };
        }

        return {
            originalDataUrl,
            compressedDataUrl: bestResult.dataUrl,
            originalSize,
            compressedSize: bestResult.size,
            compressionRatio: bestResult.ratio,
            compressionLevel: bestResult.level,
            autoLevel: autoSettings.level,
            autoReason: autoSettings.reason + ` (${bestResult.method})`,
            complexity,
            qualityMetrics: bestResult.qualityMetrics,
            settings: this.compressionLevels[bestResult.level],
            isJpeg: bestResult.isJpeg || false
        };
    }

    async tryQuantizeOnly(imageData, canvas, originalSize, colorBits) {
        const settings = { colorBits, dithering: true };
        const quantizedData = this.quantizeColors(imageData, settings);
        
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        tempCanvas.getContext('2d').putImageData(quantizedData, 0, 0);
        
        const compressedDataUrl = tempCanvas.toDataURL('image/png');
        const compressedSize = this.dataURLtoSize(compressedDataUrl);
        const ratio = ((originalSize - compressedSize) / originalSize * 100);
        
        const qualityMetrics = this.evaluateQuality(imageData, quantizedData);
        
        let level;
        if (colorBits >= 7) level = 'high';
        else if (colorBits >= 5) level = 'medium';
        else if (colorBits >= 4) level = 'low';
        else level = 'aggressive';

        return {
            dataUrl: compressedDataUrl,
            imageData: quantizedData,
            size: compressedSize,
            ratio,
            qualityMetrics,
            method: `${colorBits}bit颜色量化`,
            level
        };
    }

    async tryDownscaleQuantize(canvas, imageData, originalSize, scale) {
        const { width, height } = canvas;
        const newWidth = Math.floor(width * scale);
        const newHeight = Math.floor(height * scale);

        const downscaled = document.createElement('canvas');
        downscaled.width = newWidth;
        downscaled.height = newHeight;
        const downCtx = downscaled.getContext('2d');
        downCtx.imageSmoothingEnabled = true;
        downCtx.imageSmoothingQuality = 'high';
        downCtx.drawImage(canvas, 0, 0, newWidth, newHeight);

        const quantizedData = this.quantizeColors(
            downCtx.getImageData(0, 0, newWidth, newHeight),
            { colorBits: 4, dithering: true }
        );
        
        downCtx.putImageData(quantizedData, 0, 0);

        const finalCanvas = document.createElement('canvas');
        finalCanvas.width = width;
        finalCanvas.height = height;
        const finalCtx = finalCanvas.getContext('2d');
        finalCtx.imageSmoothingEnabled = true;
        finalCtx.imageSmoothingQuality = 'high';
        finalCtx.drawImage(downscaled, 0, 0, width, height);

        const compressedDataUrl = finalCanvas.toDataURL('image/png');
        const compressedSize = this.dataURLtoSize(compressedDataUrl);
        const ratio = ((originalSize - compressedSize) / originalSize * 100);
        
        const finalImageData = finalCtx.getImageData(0, 0, width, height);
        const qualityMetrics = this.evaluateQuality(imageData, finalImageData);

        return {
            dataUrl: compressedDataUrl,
            imageData: finalImageData,
            size: compressedSize,
            ratio,
            qualityMetrics,
            method: `降采样${Math.round(scale * 100)}%+量化`,
            level: 'aggressive'
        };
    }

    async tryJPEGDirect(canvas, imageData, originalSize, quality) {
        const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
        const jpegSize = this.dataURLtoSize(jpegDataUrl);
        const ratio = ((originalSize - jpegSize) / originalSize * 100);
        
        const jpegCanvas = await this.loadImageToCanvas(jpegDataUrl, canvas.width, canvas.height);
        const jpegImageData = jpegCanvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        const qualityMetrics = this.evaluateQuality(imageData, jpegImageData);
        
        let level;
        if (quality >= 0.7) level = 'high';
        else if (quality >= 0.5) level = 'medium';
        else if (quality >= 0.3) level = 'low';
        else level = 'aggressive';

        return {
            dataUrl: jpegDataUrl,
            imageData: jpegImageData,
            size: jpegSize,
            ratio,
            qualityMetrics,
            method: `JPEG质量${Math.round(quality * 100)}%`,
            level,
            isJpeg: true
        };
    }

    async tryAggressive(canvas, imageData, originalSize) {
        const { width, height } = canvas;
        
        const scale = 0.5;
        const newWidth = Math.floor(width * scale);
        const newHeight = Math.floor(height * scale);

        const downscaled = document.createElement('canvas');
        downscaled.width = newWidth;
        downscaled.height = newHeight;
        const downCtx = downscaled.getContext('2d');
        downCtx.drawImage(canvas, 0, 0, newWidth, newHeight);

        const jpegDataUrl = downscaled.toDataURL('image/jpeg', 0.3);
        const jpegCanvas = await this.loadImageToCanvas(jpegDataUrl, newWidth, newHeight);
        
        const quantizedData = this.quantizeColors(
            jpegCanvas.getContext('2d').getImageData(0, 0, newWidth, newHeight),
            { colorBits: 3, dithering: true }
        );
        jpegCanvas.getContext('2d').putImageData(quantizedData, 0, 0);

        const finalCanvas = document.createElement('canvas');
        finalCanvas.width = width;
        finalCanvas.height = height;
        const finalCtx = finalCanvas.getContext('2d');
        finalCtx.imageSmoothingEnabled = true;
        finalCtx.drawImage(jpegCanvas, 0, 0, width, height);

        const compressedDataUrl = finalCanvas.toDataURL('image/png');
        const compressedSize = this.dataURLtoSize(compressedDataUrl);
        const ratio = ((originalSize - compressedSize) / originalSize * 100);
        
        const finalImageData = finalCtx.getImageData(0, 0, width, height);
        const qualityMetrics = this.evaluateQuality(imageData, finalImageData);

        return {
            dataUrl: compressedDataUrl,
            imageData: finalImageData,
            size: compressedSize,
            ratio,
            qualityMetrics,
            method: '强力压缩（降采样+JPEG+量化）',
            level: 'aggressive'
        };
    }

    async loadImageToCanvas(dataUrl, width, height) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas);
            };
            img.onerror = reject;
            img.src = dataUrl;
        });
    }

    quantizeColors(imageData, settings) {
        const { data, width, height } = imageData;
        const newData = new Uint8ClampedArray(data);
        const { colorBits, dithering } = settings;
        const levels = Math.pow(2, colorBits);
        const step = 255 / (levels - 1);

        if (dithering) {
            const errors = new Array(height + 2).fill(null).map(() => 
                new Array(width + 2).fill(null).map(() => [0, 0, 0])
            );

            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const idx = (y * width + x) * 4;

                    let r = data[idx] + errors[y + 1][x + 1][0];
                    let g = data[idx + 1] + errors[y + 1][x + 1][1];
                    let b = data[idx + 2] + errors[y + 1][x + 1][2];

                    r = Math.max(0, Math.min(255, r));
                    g = Math.max(0, Math.min(255, g));
                    b = Math.max(0, Math.min(255, b));

                    const newR = Math.round(r / step) * step;
                    const newG = Math.round(g / step) * step;
                    const newB = Math.round(b / step) * step;

                    newData[idx] = newR;
                    newData[idx + 1] = newG;
                    newData[idx + 2] = newB;
                    newData[idx + 3] = data[idx + 3];

                    const errR = r - newR;
                    const errG = g - newG;
                    const errB = b - newB;

                    errors[y + 1][x + 2][0] += errR * 7 / 16;
                    errors[y + 1][x + 2][1] += errG * 7 / 16;
                    errors[y + 1][x + 2][2] += errB * 7 / 16;

                    errors[y + 2][x][0] += errR * 3 / 16;
                    errors[y + 2][x][1] += errG * 3 / 16;
                    errors[y + 2][x][2] += errB * 3 / 16;

                    errors[y + 2][x + 1][0] += errR * 5 / 16;
                    errors[y + 2][x + 1][1] += errG * 5 / 16;
                    errors[y + 2][x + 1][2] += errB * 5 / 16;

                    errors[y + 2][x + 2][0] += errR * 1 / 16;
                    errors[y + 2][x + 2][1] += errG * 1 / 16;
                    errors[y + 2][x + 2][2] += errB * 1 / 16;
                }
            }
        } else {
            for (let i = 0; i < data.length; i += 4) {
                newData[i] = Math.round(data[i] / step) * step;
                newData[i + 1] = Math.round(data[i + 1] / step) * step;
                newData[i + 2] = Math.round(data[i + 2] / step) * step;
                newData[i + 3] = data[i + 3];
            }
        }

        return new ImageData(newData, width, height);
    }

    evaluateQuality(originalData, compressedData) {
        const original = originalData.data;
        const compressed = compressedData.data;
        const pixelCount = original.length / 4;

        let mse = 0;
        let maxDiff = 0;
        let totalDiff = 0;
        let pixelsWithDiff = 0;

        const sampleStep = Math.max(1, Math.floor(Math.sqrt(pixelCount) / 80));
        let sampledCount = 0;

        const origMeans = [0, 0, 0];
        const compMeans = [0, 0, 0];

        for (let i = 0; i < original.length; i += 4 * sampleStep) {
            for (let c = 0; c < 3; c++) {
                origMeans[c] += original[i + c];
                compMeans[c] += compressed[i + c];
            }
            sampledCount++;
        }

        for (let c = 0; c < 3; c++) {
            origMeans[c] /= sampledCount;
            compMeans[c] /= sampledCount;
        }

        let origVar = [0, 0, 0];
        let compVar = [0, 0, 0];
        let covar = [0, 0, 0];

        sampledCount = 0;

        for (let i = 0; i < original.length; i += 4 * sampleStep) {
            let pixelDiff = 0;

            for (let c = 0; c < 3; c++) {
                const o = original[i + c];
                const p = compressed[i + c];
                const diff = o - p;

                mse += diff * diff;
                pixelDiff += Math.abs(diff);

                origVar[c] += (o - origMeans[c]) * (o - origMeans[c]);
                compVar[c] += (p - compMeans[c]) * (p - compMeans[c]);
                covar[c] += (o - origMeans[c]) * (p - compMeans[c]);
            }

            if (pixelDiff > 0) {
                pixelsWithDiff++;
                totalDiff += pixelDiff;
                maxDiff = Math.max(maxDiff, pixelDiff);
            }

            sampledCount++;
        }

        mse /= (sampledCount * 3);
        const rmse = Math.sqrt(mse);

        let psnr;
        if (mse > 0) {
            psnr = 20 * Math.log10(255 / Math.sqrt(mse));
        } else {
            psnr = 100;
        }

        const C1 = Math.pow(0.01 * 255, 2);
        const C2 = Math.pow(0.03 * 255, 2);
        let ssimTotal = 0;

        for (let c = 0; c < 3; c++) {
            origVar[c] /= sampledCount;
            compVar[c] /= sampledCount;
            covar[c] /= sampledCount;

            const ssimChannel = ((2 * origMeans[c] * compMeans[c] + C1) * (2 * covar[c] + C2)) /
                ((origMeans[c] * origMeans[c] + compMeans[c] * compMeans[c] + C1) *
                    (origVar[c] + compVar[c] + C2));
            ssimTotal += ssimChannel;
        }
        const ssim = ssimTotal / 3;

        const avgDiff = pixelsWithDiff > 0 ? totalDiff / pixelsWithDiff : 0;
        const diffPercentage = (pixelsWithDiff / sampledCount) * 100;

        let qualityScore = 100;
        if (psnr >= 45) {
            qualityScore = 95 + Math.min(5, (psnr - 45) / 2);
        } else if (psnr >= 40) {
            qualityScore = 85 + (psnr - 40) * 2;
        } else if (psnr >= 35) {
            qualityScore = 70 + (psnr - 35) * 3;
        } else if (psnr >= 30) {
            qualityScore = 50 + (psnr - 30) * 4;
        } else if (psnr >= 25) {
            qualityScore = 30 + (psnr - 25) * 4;
        } else {
            qualityScore = Math.max(0, psnr * 1.2);
        }

        qualityScore = Math.min(100, Math.max(0, qualityScore));

        let qualityLevel;
        if (qualityScore >= 90) qualityLevel = 'excellent';
        else if (qualityScore >= 75) qualityLevel = 'good';
        else if (qualityScore >= 60) qualityLevel = 'fair';
        else if (qualityScore >= 40) qualityLevel = 'poor';
        else qualityLevel = 'bad';

        return {
            mse: mse.toFixed(4),
            rmse: rmse.toFixed(4),
            psnr: psnr.toFixed(2),
            ssim: ssim.toFixed(4),
            maxDiff,
            avgDiff: avgDiff.toFixed(2),
            diffPercentage: diffPercentage.toFixed(2),
            qualityScore: qualityScore.toFixed(1),
            qualityLevel
        };
    }

    dataURLtoSize(dataUrl) {
        const base64 = dataUrl.split(',')[1];
        const padded = base64.replace(/=/g, '');
        return Math.floor(padded.length * 0.75);
    }

    formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }

    getQualityLevelText(level) {
        const texts = {
            excellent: '优秀',
            good: '良好',
            fair: '一般',
            poor: '较差',
            bad: '很差'
        };
        return texts[level] || level;
    }

    getCompressionLevelText(level) {
        const texts = {
            lossless: '无损',
            high: '高质量',
            medium: '中等',
            low: '低质量',
            aggressive: '强力'
        };
        return texts[level] || level;
    }
}

if (typeof window !== 'undefined') {
    window.PNGCompressor = PNGCompressor;
}
