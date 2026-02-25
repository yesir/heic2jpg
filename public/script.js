const fileInput = document.getElementById('fileInput');
const uploadArea = document.getElementById('uploadArea');
const fileList = document.getElementById('fileList');
const convertBtn = document.getElementById('convertBtn');
const clearBtn = document.getElementById('clearBtn');
const results = document.getElementById('results');

let files = [];

// 格式化文件大小
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// 添加文件到列表
function addFiles(newFiles) {
    Array.from(newFiles).forEach(file => {
        // 检查是否已存在
        if (files.find(f => f.name === file.name && f.size === file.size)) {
            return;
        }

        // 检查文件类型
        const ext = file.name.split('.').pop().toLowerCase();
        if (ext !== 'heic' && ext !== 'heif') {
            alert(`文件 ${file.name} 不是HEIC/HEIF格式`);
            return;
        }

        files.push({
            file: file,
            name: file.name,
            size: file.size,
            status: 'waiting'
        });
    });

    updateFileList();
    updateButtons();
}

// 更新文件列表显示
function updateFileList() {
    if (files.length === 0) {
        fileList.classList.remove('show');
        return;
    }

    fileList.classList.add('show');
    fileList.innerHTML = files.map((fileData, index) => {
        const statusText = {
            'waiting': '等待转换',
            'converting': '转换中...',
            'success': '转换成功',
            'error': '转换失败'
        };

        return `
            <div class="file-item">
                <div class="file-info">
                    <div class="file-icon">📷</div>
                    <div>
                        <div class="file-name">${fileData.name}</div>
                        <div class="file-size">${formatFileSize(fileData.size)}</div>
                    </div>
                </div>
                <div class="file-status ${fileData.status}">
                    ${statusText[fileData.status]}
                </div>
            </div>
        `;
    }).join('');
}

// 更新按钮状态
function updateButtons() {
    const hasFiles = files.length > 0;
    const hasWaiting = files.some(f => f.status === 'waiting');
    const isConverting = files.some(f => f.status === 'converting');

    convertBtn.disabled = !hasFiles || !hasWaiting || isConverting;
    clearBtn.style.display = hasFiles ? 'block' : 'none';
}

// 文件选择
fileInput.addEventListener('change', (e) => {
    addFiles(e.target.files);
});

// 拖放功能
uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    addFiles(e.dataTransfer.files);
});

uploadArea.addEventListener('click', () => {
    fileInput.click();
});

// 转换文件
async function convertFile(fileData) {
    fileData.status = 'converting';
    updateFileList();
    updateButtons();

    const formData = new FormData();
    formData.append('heicFile', fileData.file);

    try {
        const response = await fetch('/convert', {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error || '转换失败');
        }

        // 获取文件名
        const contentDisposition = response.headers.get('Content-Disposition');
        let filename = 'converted.jpg';
        if (contentDisposition) {
            // 处理可能的编码文件名 filename*=UTF-8''... 或 filename="..."
            const utf8Match = contentDisposition.match(/filename\*=UTF-8''(.+)/i);
            const normalMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
            
            if (utf8Match) {
                filename = decodeURIComponent(utf8Match[1]);
            } else if (normalMatch) {
                filename = normalMatch[1].replace(/^["']|["']$/g, '');
            }
        }

        // 确保文件扩展名是.jpg
        const nameWithoutExt = filename.replace(/\.(heic|heif|jpg|jpeg)$/i, '');
        filename = nameWithoutExt + '.jpg';

        // 下载文件
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);

        fileData.status = 'success';
        addResult(fileData.name, filename, true);
    } catch (error) {
        console.error('转换错误:', error);
        fileData.status = 'error';
        addResult(fileData.name, null, false, error.message);
    }

    updateFileList();
    updateButtons();
}

// 添加结果
function addResult(originalName, convertedName, success, errorMessage = null) {
    const resultItem = document.createElement('div');
    resultItem.className = 'result-item';

    if (success) {
        resultItem.innerHTML = `
            <div class="result-info">
                <div class="result-name">${originalName}</div>
                <div class="result-message">✓ 转换成功！</div>
            </div>
        `;
    } else {
        resultItem.innerHTML = `
            <div class="result-info">
                <div class="result-name">${originalName}</div>
                <div class="result-message" style="color: #dc3545;">✗ ${errorMessage || '转换失败'}</div>
            </div>
        `;
    }

    results.insertBefore(resultItem, results.firstChild);
}

// 转换所有文件
convertBtn.addEventListener('click', async () => {
    const waitingFiles = files.filter(f => f.status === 'waiting');
    
    for (const fileData of waitingFiles) {
        await convertFile(fileData);
        // 添加小延迟，避免同时处理太多文件
        await new Promise(resolve => setTimeout(resolve, 500));
    }
});

// 清空列表
clearBtn.addEventListener('click', () => {
    files = [];
    fileInput.value = '';
    updateFileList();
    updateButtons();
    results.innerHTML = '';
});

// 初始化
updateButtons();

