# ---------- 构建阶段 ----------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app

# 先拷贝 Maven 配置，利用 Docker 层缓存
COPY pom.xml ./
COPY .mvn .mvn
COPY mvnw mvnw.cmd ./

RUN chmod +x mvnw \
    && ./mvnw -B dependency:go-offline

# Checkstyle、SpotBugs 等构建配置必须随源码一起复制
COPY config ./config
COPY src ./src

# 打包；测试由 CI 单独执行
RUN ./mvnw -B clean package -DskipTests

# 只保留 Spring Boot 可执行 fat jar
RUN mkdir -p /app/artifact \
    && find target -maxdepth 1 -type f \
        -name 'merchant-copilot-backend-*.jar' \
        ! -name '*-sources.jar' \
        ! -name '*-javadoc.jar' \
        ! -name '*.jar.original' \
        -exec cp {} /app/artifact/app.jar \;

# ---------- 运行阶段 ----------
FROM eclipse-temurin:21-jre

# 验证码字体支持
RUN apt-get update \
    && apt-get install -y --no-install-recommends fontconfig \
    && rm -rf /var/lib/apt/lists/*

# 非 root 用户运行
RUN groupadd --system app \
    && useradd --system --gid app --home-dir /app app

WORKDIR /app

COPY --from=build /app/artifact/app.jar /app/app.jar

# 上传文件目录，建议挂载持久化卷
RUN mkdir -p /app/data/uploads \
    && chown -R app:app /app

USER app

ENV SPRING_PROFILES_ACTIVE=prod \
    JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0" \
    UPLOAD_DIR=/app/data/uploads

EXPOSE 8080

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
