FROM eclipse-temurin:17-jre-jammy

ENV TZ=Asia/Shanghai \
    LANG=C.UTF-8

RUN groupadd --gid 10001 easyexam \
    && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin easyexam \
    && mkdir -p /app /data/uploads \
    && chown -R 10001:10001 /app /data

WORKDIR /app

COPY --chown=10001:10001 easyexam-server-0.1.0-SNAPSHOT.jar /app/app.jar
COPY --chmod=755 healthcheck.sh /app/healthcheck.sh

USER 10001:10001
EXPOSE 8080

ENTRYPOINT ["java", \
  "-Xms96m", \
  "-Xmx256m", \
  "-XX:+UseSerialGC", \
  "-XX:MaxMetaspaceSize=128m", \
  "-XX:+ExitOnOutOfMemoryError", \
  "-Duser.timezone=Asia/Shanghai", \
  "-Dfile.encoding=UTF-8", \
  "-jar", "/app/app.jar"]