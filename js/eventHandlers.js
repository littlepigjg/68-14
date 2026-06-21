class EventHandlers {
    constructor(app) {
        this.app = app;
    }

    bindStyleButtons() {
        document.querySelectorAll('.style-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const style = e.target.dataset.style;
                await this.applyStyle(style);
                this.app.generatePreview();
            });
        });
    }

    async applyStyle(styleName) {
        this.app.currentStyle = styleName;
        
        document.querySelectorAll('.style-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        document.querySelector(`[data-style="${styleName}"]`).classList.add('active');
        
        const style = HandwritingStyles[styleName];
        if (!style) return;
        
        const options = { ...style };
        delete options.name;
        delete options.description;
        delete options.fontKey;
        
        if (style.fontKey && style.fontKey !== 'custom') {
            await FontLoader.loadGoogleFont(style.fontKey);
            options.fontFamily = FontLoader.getFontFamily(style.fontKey);
        } else if (styleName === 'custom' && this.app.customFontFamily) {
            options.fontFamily = this.app.customFontFamily;
        }
        
        this.app.renderer.setOptions(options);
        this.updateUIFromOptions(options);
    }

    bindColorButtons() {
        document.querySelectorAll('.color-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                this.app.renderer.setOptions({ paperColor: e.target.dataset.color });
                this.app.generatePreview();
            });
        });

        document.querySelectorAll('.ink-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.ink-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                this.app.renderer.setOptions({ inkColor: e.target.dataset.color });
                this.app.generatePreview();
            });
        });
    }

    bindParamSliders() {
        const params = ['fontSize', 'charSpacing', 'lineHeight', 'slantAngle', 'inkDensity', 'randomOffset', 'strokeNoise', 'pageWidth', 'pageHeight', 'padding'];
        
        params.forEach(param => {
            const input = document.getElementById(param);
            const valueDisplay = document.getElementById(param + 'Value');
            
            if (input && valueDisplay) {
                input.addEventListener('input', (e) => {
                    this.updateParamDisplay(param, e.target.value);
                    this.updateRendererOption(param, e.target.value);
                    this.app.debouncedGenerate();
                });
            }
        });
    }

    bindTextInput() {
        document.getElementById('textInput').addEventListener('input', () => {
            this.app.debouncedGenerate();
        });
    }

    bindActionButtons() {
        document.getElementById('generateBtn').addEventListener('click', () => {
            this.app.renderer.seed = Math.random();
            this.app.generatePreview();
        });

        document.getElementById('exportBtn').addEventListener('click', () => {
            this.app.exportCurrentPage();
        });

        document.getElementById('exportAllBtn').addEventListener('click', () => {
            this.app.exportAllPages();
        });

        document.getElementById('exportLongBtn').addEventListener('click', () => {
            this.app.exportLongImage();
        });
    }

    bindPageNavigation() {
        document.getElementById('prevPage').addEventListener('click', () => {
            this.app.changePage(-1);
        });

        document.getElementById('nextPage').addEventListener('click', () => {
            this.app.changePage(1);
        });
    }

    bindFontUpload() {
        document.getElementById('fontFile').addEventListener('change', (e) => {
            this.handleFontUpload(e.target.files[0]);
        });
    }

    async handleFontUpload(file) {
        if (!file) return;
        
        const validExtensions = ['.ttf', '.otf', '.woff', '.woff2'];
        const fileName = file.name.toLowerCase();
        const isValid = validExtensions.some(ext => fileName.endsWith(ext));
        
        if (!isValid) {
            alert('请上传TTF、OTF、WOFF或WOFF2格式的字体文件');
            return;
        }
        
        const maxSize = 50 * 1024 * 1024;
        if (file.size > maxSize) {
            alert('字体文件过大（最大50MB），请选择较小的字体文件');
            return;
        }
        
        let useServer = true;
        try {
            const response = await fetch('http://localhost:5000/api/fonts', {
                method: 'HEAD'
            });
            useServer = response.ok;
        } catch (error) {
            useServer = false;
        }
        
        if (useServer && this.app.fontManager) {
            try {
                this.app.exportManager.showProgressModal('正在上传字体...');
                
                const fontInfo = await this.app.fontManager.uploadFont(file, (progress, message) => {
                    this.app.exportManager.updateProgressModal(progress, message);
                });
                
                this.app.exportManager.hideProgressModal();
                
                this.app.customFontFamily = `'${fontInfo.fontFamily}', serif`;
                document.getElementById('fontName').textContent = `✓ ${fontInfo.name} (已保存到服务端)`;
                
                await this.applyStyle('custom');
                this.app.renderer.setOptions({ fontFamily: this.app.customFontFamily });
                this.app.generatePreview();
                
            } catch (error) {
                this.app.exportManager.hideProgressModal();
                console.warn('服务端上传失败，使用浏览器本地上传:', error);
                this.handleFontUploadBrowser(file);
            }
        } else {
            this.handleFontUploadBrowser(file);
        }
    }

    handleFontUploadBrowser(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const fontData = e.target.result;
            const fontName = 'CustomHandwritingFont';
            
            const fontFace = new FontFace(fontName, fontData);
            fontFace.load().then((loadedFace) => {
                document.fonts.add(loadedFace);
                
                this.app.customFontFamily = `'${fontName}', serif`;
                
                document.getElementById('fontName').textContent = `✓ ${file.name} (本地临时)`;
                
                this.applyStyle('custom');
                this.app.renderer.setOptions({ fontFamily: this.app.customFontFamily });
                this.app.generatePreview();
            }).catch((err) => {
                console.error('字体加载失败:', err);
                alert('字体加载失败，请检查文件格式');
            });
        };
        reader.readAsArrayBuffer(file);
    }

    bindKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'Enter') {
                e.preventDefault();
                this.app.renderer.seed = Math.random();
                this.app.generatePreview();
            }
        });
    }

    bindCompressionControls() {
        const enableCompression = document.getElementById('enableCompression');
        const compressionModeRadios = document.querySelectorAll('input[name="compressionMode"]');
        const compressionLevel = document.getElementById('compressionLevel');
        const compressionLevelValue = document.getElementById('compressionLevelValue');
        const manualCompressionContainer = document.getElementById('manualCompressionContainer');
        const previewCompressionBtn = document.getElementById('previewCompressionBtn');
        const closeCompressionModal = document.getElementById('closeCompressionModal');
        const downloadOriginalBtn = document.getElementById('downloadOriginalBtn');
        const downloadCompressedBtn = document.getElementById('downloadCompressedBtn');

        if (enableCompression) {
            enableCompression.addEventListener('change', (e) => {
                const enabled = e.target.checked;
                this.app.exportManager.setCompressionOptions({ enableCompression: enabled });
                
                const modeContainer = document.getElementById('compressionModeContainer');
                const previewBtn = document.getElementById('previewCompressionBtn');
                if (modeContainer) {
                    modeContainer.style.opacity = enabled ? '1' : '0.5';
                    modeContainer.style.pointerEvents = enabled ? 'auto' : 'none';
                }
                if (manualCompressionContainer) {
                    manualCompressionContainer.style.opacity = enabled ? '1' : '0.5';
                    manualCompressionContainer.style.pointerEvents = enabled ? 'auto' : 'none';
                }
                if (previewBtn) {
                    previewBtn.disabled = !enabled;
                }
            });
        }

        compressionModeRadios.forEach(radio => {
            radio.addEventListener('change', (e) => {
                const mode = e.target.value;
                this.app.exportManager.setCompressionOptions({ compressionMode: mode });
                
                if (manualCompressionContainer) {
                    manualCompressionContainer.style.display = mode === 'manual' ? 'block' : 'none';
                }
            });
        });

        if (compressionLevel && compressionLevelValue) {
            const levelTexts = {
                lossless: '无损',
                high: '高质量',
                medium: '中等',
                low: '低质量',
                aggressive: '强力'
            };
            
            compressionLevel.addEventListener('change', (e) => {
                const level = e.target.value;
                this.app.exportManager.setCompressionOptions({ compressionLevel: level });
                compressionLevelValue.textContent = levelTexts[level] || level;
            });
        }

        if (previewCompressionBtn) {
            previewCompressionBtn.addEventListener('click', () => {
                this.previewCompression();
            });
        }

        if (closeCompressionModal) {
            closeCompressionModal.addEventListener('click', () => {
                this.closeCompressionModal();
            });
        }

        const modal = document.getElementById('compressionModal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.closeCompressionModal();
                }
            });
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const modal = document.getElementById('compressionModal');
                if (modal && modal.style.display !== 'none') {
                    this.closeCompressionModal();
                }
            }
        });

        if (downloadOriginalBtn) {
            downloadOriginalBtn.addEventListener('click', () => {
                if (this.app.exportManager.lastCompressionResult) {
                    this.app.exportManager.downloadImage(
                        this.app.exportManager.lastCompressionResult.originalDataUrl,
                        'handwriting_original.png'
                    );
                }
            });
        }

        if (downloadCompressedBtn) {
            downloadCompressedBtn.addEventListener('click', () => {
                if (this.app.exportManager.lastCompressionResult) {
                    const isJpeg = this.app.exportManager.lastCompressionResult.isJpeg;
                    this.app.exportManager.downloadImage(
                        this.app.exportManager.lastCompressionResult.compressedDataUrl,
                        'handwriting_compressed.png',
                        isJpeg
                    );
                }
            });
        }
    }

    async previewCompression() {
        const previewCanvas = document.getElementById('previewCanvas');
        if (!previewCanvas || previewCanvas.width === 0) {
            alert('请先生成预览图片');
            return;
        }

        const modal = document.getElementById('compressionModal');
        if (modal) {
            modal.style.display = 'flex';
            document.body.style.overflow = 'hidden';
        }

        try {
            this.app.exportManager.showProgressModal('正在分析并压缩图片...');
            
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = previewCanvas.width;
            tempCanvas.height = previewCanvas.height;
            const tempCtx = tempCanvas.getContext('2d');
            tempCtx.drawImage(previewCanvas, 0, 0);

            const result = await this.app.exportManager.compressCanvas(tempCanvas, (progress, message) => {
                this.app.exportManager.updateProgressModal(progress, message);
            });

            this.app.exportManager.lastCompressionResult = result;
            this.updateCompressionModal(result);
            
        } catch (error) {
            console.error('压缩预览失败:', error);
            alert('压缩预览失败: ' + error.message);
        } finally {
            this.app.exportManager.hideProgressModal();
        }
    }

    updateCompressionModal(result) {
        const compressor = this.app.exportManager.compressor;

        document.getElementById('autoCompressionReason').textContent = result.autoReason || '-';
        document.getElementById('compressionLevelDisplay').textContent = 
            compressor.getCompressionLevelText(result.compressionLevel || result.autoLevel);
        document.getElementById('complexityScore').textContent = 
            (result.complexity ? (result.complexity.score * 100).toFixed(1) + '%' : '-');

        const originalSize = result.originalSize || compressor.dataURLtoSize(result.originalDataUrl);
        const compressedSize = result.compressedSize || compressor.dataURLtoSize(result.compressedDataUrl);
        
        document.getElementById('originalSize').textContent = compressor.formatSize(originalSize) + ' (PNG)';
        
        const formatText = result.isJpeg ? ' (JPEG)' : ' (PNG)';
        document.getElementById('compressedSize').textContent = compressor.formatSize(compressedSize) + formatText;

        document.getElementById('originalPreview').src = result.originalDataUrl;
        document.getElementById('compressedPreview').src = result.compressedDataUrl;

        document.getElementById('compressionRatio').textContent = 
            result.compressionRatio.toFixed(1) + '%';
        document.getElementById('psnrValue').textContent = result.qualityMetrics.psnr;
        document.getElementById('ssimValue').textContent = result.qualityMetrics.ssim;
        document.getElementById('qualityScore').textContent = result.qualityMetrics.qualityScore;

        document.getElementById('qualityLevel').textContent = 
            compressor.getQualityLevelText(result.qualityMetrics.qualityLevel);
        document.getElementById('mseValue').textContent = result.qualityMetrics.mse;
        document.getElementById('maxDiffValue').textContent = result.qualityMetrics.maxDiff;
        document.getElementById('diffPercentValue').textContent = result.qualityMetrics.diffPercentage + '%';

        const ratioEl = document.getElementById('compressionRatio');
        if (result.compressionRatio >= 60) {
            ratioEl.style.color = '#4caf50';
        } else if (result.compressionRatio >= 40) {
            ratioEl.style.color = '#ff9800';
        } else {
            ratioEl.style.color = '#f44336';
        }
    }

    closeCompressionModal() {
        const modal = document.getElementById('compressionModal');
        if (modal) {
            modal.style.display = 'none';
            document.body.style.overflow = '';
        }
    }

    updateParamDisplay(param, value) {
        const valueDisplay = document.getElementById(param + 'Value');
        if (!valueDisplay) return;
        
        switch (param) {
            case 'fontSize':
            case 'charSpacing':
            case 'randomOffset':
            case 'pageWidth':
            case 'pageHeight':
            case 'padding':
                valueDisplay.textContent = value + 'px';
                break;
            case 'lineHeight':
                valueDisplay.textContent = parseFloat(value).toFixed(1);
                break;
            case 'slantAngle':
                valueDisplay.textContent = value + '°';
                break;
            case 'inkDensity':
            case 'strokeNoise':
                valueDisplay.textContent = value + '%';
                break;
            default:
                valueDisplay.textContent = value;
        }
    }

    updateRendererOption(param, value) {
        const numValue = parseFloat(value);
        this.app.renderer.setOptions({ [param]: numValue });
    }

    updateUIFromOptions(options) {
        const paramMap = {
            fontSize: 'fontSize',
            charSpacing: 'charSpacing',
            lineHeight: 'lineHeight',
            slantAngle: 'slantAngle',
            inkDensity: 'inkDensity',
            randomOffset: 'randomOffset',
            strokeNoise: 'strokeNoise'
        };
        
        for (const [optionKey, inputId] of Object.entries(paramMap)) {
            const input = document.getElementById(inputId);
            if (input && options[optionKey] !== undefined) {
                input.value = options[optionKey];
                this.updateParamDisplay(inputId, options[optionKey]);
            }
        }
    }

    bindAll() {
        this.bindStyleButtons();
        this.bindColorButtons();
        this.bindParamSliders();
        this.bindTextInput();
        this.bindActionButtons();
        this.bindPageNavigation();
        this.bindFontUpload();
        this.bindKeyboardShortcuts();
        this.bindCompressionControls();
    }
}

if (typeof window !== 'undefined') {
    window.EventHandlers = EventHandlers;
}
