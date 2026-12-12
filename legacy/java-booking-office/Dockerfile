# Java 17 booking office (prompt layout). Build needs Maven inside the image;
# host verification used javac --release 17 (Maven is absent on the dev host).
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /build
COPY pom.xml .
COPY src ./src
RUN mvn -q -DskipTests package

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /build/target/java-booking-office-0.1.0.jar /app/legacy-office.jar
ENV LEGACY_INBOUND_DIR=/drop/inbound LEGACY_OUTBOUND_DIR=/drop/outbound EXPORT_INTERVAL_SECONDS=60
RUN addgroup -S app && adduser -S app -G app && mkdir -p /drop/inbound /drop/outbound && chown -R app:app /drop
USER app
VOLUME ["/drop/inbound", "/drop/outbound"]
ENTRYPOINT ["java", "-jar", "/app/legacy-office.jar"]
CMD ["export-schedule"]
