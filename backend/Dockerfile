# ---------- 构建阶段 ----------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app

# 先拷贝 pom 与 wrapper，利用 Docker 层缓存加速依赖下载
COPY pom.xml ./
COPY .mvn .mvn
COPY mvnw mvnw.cmd ./
RUN chmod +x mvnw && ./mvnw -B -q dependency:go-offline

# 再拷贝源码并打包（跳过测试，测试由 CI 负责）
COPY src ./src
RUN ./mvnw -B -q clean package -DskipTests

# ---------- 运行阶段 ----------
FROM eclipse-temurin:21-jre
# 安装 fontconfig，保证验证码图片在 headless 容器中可正常渲染文字
RUN apt-get update \
    && apt-get install -y --no-install-recommends fontconfig \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# 仅拷贝可执行 fat jar（排除 spring-ai-*-sources.jar 与 *.jar.original）
COPY --from=build /app/target/merchant-copilot-backend-*.jar /app/app.jar

ENV SPRING_PROFILES_ACTIVE=prod \
    JAVA_OPTS=""
EXPOSE 8080

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
