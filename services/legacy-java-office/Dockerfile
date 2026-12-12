FROM eclipse-temurin:21-jdk-alpine
WORKDIR /app
COPY src/LegacyOfficeServer.java /app/src/LegacyOfficeServer.java
RUN mkdir -p /app/out && javac -d /app/out /app/src/LegacyOfficeServer.java
EXPOSE 3005
CMD ["java", "-cp", "/app/out", "LegacyOfficeServer"]
