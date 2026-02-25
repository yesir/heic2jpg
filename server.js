const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const convert = require('heic-convert');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// 创建uploads和outputs目录
const uploadsDir = path.join(__dirname, 'uploads');
const outputsDir = path.join(__dirname, 'outputs');

[uploadsDir, outputsDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// 配置multer用于文件上传
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.heic' || ext === '.heif') {
      cb(null, true);
    } else {
      cb(new Error('只支持HEIC/HEIF格式的文件'));
    }
  }
});

// 静态文件服务
app.use(express.static('public'));

// 使用heic-convert进行转换（备选方案）
async function convertWithHeicConvert(inputPath, outputPath) {
  const inputBuffer = fs.readFileSync(inputPath);
  const outputBuffer = await convert({
    buffer: inputBuffer,
    format: 'JPEG',
    quality: 0.9
  });
  fs.writeFileSync(outputPath, outputBuffer);
}

// 使用sharp进行转换（主要方案）
async function convertWithSharp(inputPath, outputPath) {
  await sharp(inputPath)
    .jpeg({ quality: 90 })
    .toFile(outputPath);
}

// 转换API端点
app.post('/convert', upload.single('heicFile'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: '没有上传文件' });
  }

  const inputPath = req.file.path;
  // 使用原始文件名生成输出文件名，保持用户友好的文件名
  const originalName = req.file.originalname;
  const originalNameWithoutExt = path.basename(originalName, path.extname(originalName));
  const outputFilename = originalNameWithoutExt + '.jpg';
  const outputPath = path.join(outputsDir, outputFilename);

  // 检查文件是否存在且可读
  try {
    if (!fs.existsSync(inputPath)) {
      throw new Error('上传的文件不存在');
    }
    
    const stats = fs.statSync(inputPath);
    if (stats.size === 0) {
      throw new Error('文件为空');
    }
  } catch (error) {
    if (fs.existsSync(inputPath)) {
      fs.unlinkSync(inputPath);
    }
    return res.status(400).json({ 
      error: '文件验证失败: ' + error.message 
    });
  }

  let conversionSuccess = false;
  let lastError = null;

  // 首先尝试使用Sharp转换
  try {
    console.log('尝试使用Sharp转换...');
    await convertWithSharp(inputPath, outputPath);
    conversionSuccess = true;
    console.log('Sharp转换成功');
  } catch (sharpError) {
    console.log('Sharp转换失败:', sharpError.message);
    lastError = sharpError;
    
    // 如果Sharp失败，尝试使用heic-convert
    try {
      console.log('尝试使用heic-convert转换...');
      await convertWithHeicConvert(inputPath, outputPath);
      conversionSuccess = true;
      console.log('heic-convert转换成功');
    } catch (heicError) {
      console.log('heic-convert转换失败:', heicError.message);
      lastError = heicError;
    }
  }

  // 清理上传的临时文件
  if (fs.existsSync(inputPath)) {
    try {
      fs.unlinkSync(inputPath);
    } catch (cleanupError) {
      console.error('清理临时文件失败:', cleanupError);
    }
  }

  if (!conversionSuccess) {
    // 清理可能存在的输出文件
    if (fs.existsSync(outputPath)) {
      try {
        fs.unlinkSync(outputPath);
      } catch (e) {}
    }

    // 提供更友好的错误信息
    let errorMessage = '转换失败';
    if (lastError) {
      const errorMsg = lastError.message || '';
      if (errorMsg.includes('corrupt') || errorMsg.includes('bad seek') || errorMsg.includes('end of file')) {
        errorMessage = '文件可能已损坏或格式不完整。请尝试重新从设备导出文件，或检查文件是否完整。';
      } else if (errorMsg.includes('iloc') || errorMsg.includes('file bounds')) {
        errorMessage = '文件结构异常，可能是iOS 18的新格式。请尝试使用其他转换工具或更新系统库。';
      } else {
        errorMessage = '转换失败: ' + errorMsg;
      }
    }

    return res.status(500).json({ 
      error: errorMessage,
      details: lastError ? lastError.message : '未知错误'
    });
  }

  // 检查输出文件是否存在
  if (!fs.existsSync(outputPath)) {
    return res.status(500).json({ 
      error: '转换成功但输出文件未找到' 
    });
  }

  // 返回转换后的文件
  // 确保文件名正确编码，避免特殊字符问题
  const encodedFilename = encodeURIComponent(outputFilename);
  res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"; filename*=UTF-8''${encodedFilename}`);
  res.setHeader('Content-Type', 'image/jpeg');
  
  const fileStream = fs.createReadStream(outputPath);
  fileStream.pipe(res);
  
  fileStream.on('end', () => {
    // 下载完成后删除输出文件
    setTimeout(() => {
      if (fs.existsSync(outputPath)) {
        fs.unlinkSync(outputPath);
      }
    }, 5000);
  });
  
  fileStream.on('error', (err) => {
    console.error('文件流错误:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: '下载文件时出错' });
    }
  });
});

// 健康检查端点
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
});

