import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { getTypeOrmConfig } from './database/typeorm.config';
import { AuthModule } from './modules/auth/auth.module';
import { ClinicModule } from './modules/clinic/clinic.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AuditModule } from './modules/audit/audit.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { DoctorPortalModule } from './modules/doctor-portal/doctor-portal.module';
import { DoctorsModule } from './modules/doctors/doctors.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OtpModule } from './modules/otp/otp.module';
import { BookingLookupModule } from './modules/booking-lookup/booking-lookup.module';
import { MailModule } from './modules/mail/mail.module';
import { PatientsModule } from './modules/patients/patients.module';
import { PublicBookingModule } from './modules/public-booking/public-booking.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    // Global per-IP ceiling. Routes with tighter limits (login, public booking) override it with @Throttle().
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,
            limit: Number(configService.get<string>('RATE_LIMIT_DEFAULT_PER_MINUTE', '300')),
          },
        ],
        skipIf: () => configService.get<string>('RATE_LIMIT_ENABLED', 'true') === 'false',
      }),
    }),
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const configuredSecret = configService.get<string>('JWT_SECRET');
        // Never sign production tokens with the dev fallback. Fail at startup instead.
        if (!configuredSecret && configService.get<string>('NODE_ENV') === 'production') {
          throw new Error('JWT_SECRET must be set when NODE_ENV=production');
        }
        return {
          secret: configuredSecret || 'medislot-dev-jwt-secret',
          signOptions: {
            expiresIn: configService.get<string>('JWT_EXPIRES_IN', '24h') as `${number}${'s' | 'm' | 'h' | 'd'}`,
          },
        };
      },
      inject: [ConfigService],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: getTypeOrmConfig,
    }),
    AuthModule,
    SuperAdminModule,
    ClinicModule,
    PublicBookingModule,
    // Feature placeholders from the team split. Each is empty until its owner adds code.
    DepartmentsModule,
    DoctorsModule,
    SchedulesModule,
    DoctorPortalModule,
    AttendanceModule,
    CalendarModule,
    BookingsModule,
    PatientsModule,
    AuditModule,
    InvoicesModule,
    DashboardModule,
    NotificationsModule,
    OtpModule,
    MailModule,
    BookingLookupModule,
    AssistantModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
