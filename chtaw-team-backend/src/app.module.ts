import { Controller, Get, Module } from "@nestjs/common";
import { MediaGalleryModule } from "./uploads/media-gallery.module";
import { VisibilityInterceptor } from "./common/visibility";
import { PollPrivacyInterceptor } from "./polls/poll-privacy.interceptor";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ApiTags } from "@nestjs/swagger";
import { validateEnvironment } from "./config/environment";
import { PrismaModule, PrismaService } from "./prisma/prisma.module";
import { EventsModule } from "./common/events";
import { AuthModule } from "./auth/auth.module";
import { JwtGuard, PermissionsGuard, Public } from "./auth/security";
import { UsersModule } from "./users/users.module";
import { AnalyticsModule } from "./analytics/analytics.module";
import { CollaboratorsModule } from "./users/collaborators.module";
import { ApprovalsModule } from "./approvals/approvals.module";
import { GroupsModule } from "./groups/groups.module";
import { EstablishmentsModule } from "./establishments/establishments.module";
import { ProfilePhotosModule } from "./users/profile-photos.module";
import { MessagesModule } from "./messages/messages.module";
import { PollsModule } from "./polls/polls.module";
import { AttendanceModule } from "./polls/attendance.controller";
import { UploadsModule } from "./uploads/uploads.module";
import { StorageModule } from "./uploads/storage.module";
import { RealtimeModule } from "./realtime/realtime.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { ContactModule } from "./contact/contact.module";
import { ExecutionContext, Injectable } from "@nestjs/common";
@Injectable()
class HttpThrottleGuard extends ThrottlerGuard {
  override canActivate(ctx: ExecutionContext) {
    return ctx.getType() === "http" ? super.canActivate(ctx) : Promise.resolve(true);
  }
}
@ApiTags("Health")
@Controller("health")
class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get() async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: "ok" };
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: process.env.CHTAW_ISOLATED_TESTS === "1", validate: validateEnvironment }),
    PrismaModule,
    EventsModule,
    AuthModule,
    UsersModule,
    AnalyticsModule,
    CollaboratorsModule,
    ApprovalsModule,
    GroupsModule,
    EstablishmentsModule,
    ProfilePhotosModule,
    MessagesModule,
    StorageModule,
    UploadsModule,
    MediaGalleryModule,
    PollsModule,
    AttendanceModule,
    RealtimeModule,
    NotificationsModule,
    ContactModule,
    ThrottlerModule.forRoot([{ name: "default", ttl: 60000, limit: 120 }]),
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: VisibilityInterceptor },
    { provide: APP_INTERCEPTOR, useClass: PollPrivacyInterceptor },
    { provide: APP_GUARD, useClass: HttpThrottleGuard },
    { provide: APP_GUARD, useClass: JwtGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
