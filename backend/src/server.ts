import dotenv from 'dotenv';
dotenv.config({ override: true });
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { pool, isDatabaseConnected } from './config/db';
import authRoutes from './routes/auth.routes';
import familyRoutes from './routes/family.routes';
import vitalRoutes from './routes/vitalSign.routes';
import medicalRecordRoutes from './routes/medicalRecord.routes';
import reminderRoutes from './routes/reminder.routes';
import expenseRoutes from './routes/expense.routes';
import aiRoutes from './routes/ai.routes';
import emergencyRoutes from './routes/emergency.routes';
import reportRoutes from './routes/report.routes';
import treatmentRoutes from './routes/treatment.routes';
import vaccineRoutes from './routes/vaccine.routes';
import insightsRoutes from './routes/insights.routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Middleware bảo vệ an toàn dữ liệu: Ngăn chặn tuyệt đối việc lưu tạm vào RAM khi mất kết nối Cloud Database
// Giúp người dùng luôn biết chắc chắn 100% dữ liệu đã được lưu thành công trên Cloud PostgreSQL thật.
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  // Cho phép GET (đọc dữ liệu) và health check
  if (req.method === 'GET' || req.path === '/health') {
    return next();
  }

  // Chặn các thao tác ghi dữ liệu (POST, PUT, DELETE, PATCH) nếu Cloud DB đang ngắt kết nối
  if (!isDatabaseConnected() && process.env.ALLOW_IN_MEMORY_FALLBACK !== 'true') {
    return res.status(503).json({
      message: 'Không thể kết nối đến Cơ sở dữ liệu Cloud PostgreSQL. Để đảm bảo an toàn dữ liệu của bạn không bị mất khi restart server hoặc pull code, hệ thống tạm thời từ chối lưu tạm vào RAM. Vui lòng kiểm tra lại kết nối mạng và thử lại sau ít phút.',
      error: 'CLOUD_DATABASE_DISCONNECTED',
    });
  }
  next();
});

// Express API Modules
app.use('/api/auth', authRoutes);
app.use('/api/family', familyRoutes);
app.use('/api/vitals', vitalRoutes);
app.use('/api/medical-records', medicalRecordRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/treatment', treatmentRoutes);
app.use('/api/vaccine', vaccineRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/insights', insightsRoutes);

app.get('/api/health', async (req: Request, res: Response) => {
  try {
    const isConnected = isDatabaseConnected();
    if (!isConnected) {
      return res.status(503).json({
        status: 'DISCONNECTED',
        connected: false,
        message: 'Mất kết nối với Cloud PostgreSQL Database. Đã ngắt chế độ lưu tạm RAM để chống mất dữ liệu khi pull code.',
        serverTime: new Date().toISOString(),
      });
    }

    const dbRes = await pool.query('SELECT NOW() as db_time, current_database() as db_name');
    res.status(200).json({
      status: 'OK',
      connected: true,
      message: 'Cloud PostgreSQL Database đang kết nối ổn định và an toàn',
      database: dbRes.rows[0]?.db_name,
      serverTime: dbRes.rows[0]?.db_time,
    });
  } catch (error) {
    res.status(503).json({
      status: 'DATABASE_ERROR',
      connected: false,
      message: 'Lỗi truy vấn Cloud PostgreSQL Database. Đã chặn lưu tạm RAM để bảo vệ an toàn dữ liệu.',
      error: (error as Error).message,
      serverTime: new Date().toISOString(),
    });
  }
});

// Phục vụ trực tiếp bản build Mobile App (Expo Web) (Hỗ trợ cả Cloud 24/7 & Local)
const resolveStaticDir = (candidates: string[]): string | null => {
  for (const candidate of candidates) {
    if (fs.existsSync( path.join(candidate, 'index.html') )) {
      return candidate;
    }
  }
  return null;
};

const mobileDistPath = resolveStaticDir([
  path.resolve(__dirname, '../../mobile/dist'),
  path.resolve(__dirname, '../public/mobile'),
  path.resolve(process.cwd(), 'public/mobile'),
]);

if (mobileDistPath) {
  app.use(express.static(mobileDistPath));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(mobileDistPath, 'index.html'));
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`[Family Health Backend] Express server running at http://0.0.0.0:${PORT}`);
});
