# ---------- 构建阶段 ----------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app

COPY pom.xml ./
COPY .mvn .mvn
COPY mvnw mvnw.cmd ./

RUN chmod +x mvnw \
    && ./mvnw -B dependency:go-offline

COPY config ./config
COPY src ./src

RUN ./mvnw -B clean package -DskipTests

RUN mkdir -p /app/artifact \
    && find target -maxdepth 1 -type f \
        -name 'merchant-copilot-backend-*.jar' \
        ! -name '*-sources.jar' \
        ! -name '*-javadoc.jar' \
        ! -name '*.jar.original' \
        -exec cp {} /app/artifact/app.jar \;

# ---------- 运行阶段 ----------
FROM eclipse-temurin:21-jre

RUN apt-get update && apt-get install -y --no-install-recommends \
    fontconfig \
    curl \
    wget \
    ca-certificates \
    libcups2 \
    libnss3 \
    libx11-6 \
    libxext6 \
    libxcb1 \
    fonts-wqy-zenhei \
    fonts-wqy-microhei \
    && rm -rf /var/lib/apt/lists/*

# 改成当前存在的版本，注意版本号
RUN set -eux; \
    LO_VER="26.8.4"; \
    LO_PKG="LibreOffice_${LO_VER}_Linux_x86-64_deb"; \
    cd /tmp; \
    wget --no-verbose "https://download.documentfoundation.org/libreoffice/stable/${LO_VER}/deb/x86_64/${LO_PKG}.tar.gz"; \
    tar -xf "${LO_PKG}.tar.gz"; \
    cd "${LO_PKG}/DEBS"; \
    dpkg -i *.deb || apt -f install -y --no-install-recommends -y; \
    rm -rf /tmp/*

RUN groupadd --system app \
    && useradd --system --gid app --home-dir /app app

WORKDIR /app

RUN mkdir -p /app/data/uploads /app/data/tmp \
    && chown -R app:app /app

COPY --from=build /app/artifact/app.jar /app/app.jar

ENV SPRING_PROFILES_ACTIVE=prod \
    JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0" \
    UPLOAD_DIR=/app/data/uploads \
    LIBREOFFICE_HOME=/usr/lib/libreoffice \
    TMPDIR=/app/data/tmp

EXPOSE 8080

USER app

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
