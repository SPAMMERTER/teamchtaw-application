import { RuntimeMetrics } from "./common/events";
import { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { json, urlencoded, type Request, type Response, type NextFunction } from "express";
import { ApiExceptionFilter, validationPipe } from "./common/http";
import { RestrictedSocketAdapter } from "./realtime/socket.adapter";
import { contactClientIp, type ContactHttpRequest } from "./contact/client-ip";
export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService);
  const origins = config.getOrThrow<string[]>("CORS_ORIGINS");
  const proxies = config.get<string[]>("TRUSTED_PROXY_IPS") ?? [];
  app.getHttpAdapter().getInstance().set("trust proxy", (address: string) => proxies.includes(address.replace(/^::ffff:/, "")));
  app.setGlobalPrefix("api/v1");
  const metrics = app.get(RuntimeMetrics);
  app.use((request: Request, response: Response, next: NextFunction) => {
    const start = performance.now();
    response.once("finish", () => { metrics.requests++; metrics.responseMilliseconds += performance.now() - start; if (response.statusCode >= 500) metrics.errors++; });
    next();
  });
  app.use(helmet());
  app.use("/api/v1/contact", (request: ContactHttpRequest, _response: Response, next: NextFunction) => {
    request.contactClientIp = contactClientIp(request, config.get<string[]>("CONTACT_TRUSTED_PROXY_IPS") ?? []);
    next();
  });
  app.use("/api/v1/notifications", (_request: Request, response: Response, next: NextFunction) => { response.setHeader("Cache-Control", "private, no-store"); next(); });
  app.use(json({ limit: "32kb" }));
  app.use(urlencoded({ extended: false, limit: "32kb" }));
  app.enableCors({
    origin: (origin: string | undefined, cb: (error: Error | null, allow?: boolean) => void) =>
      cb(null, !origin || origins.includes(origin)),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Session-Transport"],
    maxAge: 600,
  });
  app.useGlobalPipes(validationPipe());
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useWebSocketAdapter(new RestrictedSocketAdapter(app, origins));
  app.enableShutdownHooks();
  if (config.get<boolean>("SWAGGER_ENABLED")) {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("Team Chtaw API")
        .setDescription(
          "Backend communautaire. Tous les endpoints hors auth/health nécessitent Bearer JWT. Les routes de conversation exigent APPROVED et une appartenance au groupe.",
        )
        .setVersion("1.0.0")
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup("docs", app, doc, { swaggerOptions: { persistAuthorization: false } });
  }
  return app;
}
