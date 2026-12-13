FROM docker.redpanda.com/redpandadata/redpanda:v24.2.11 AS rpk
FROM node:22-alpine
COPY --from=rpk /opt/redpanda/libexec/rpk /usr/local/bin/rpk
WORKDIR /app
COPY lag-exporter.mjs ./lag-exporter.mjs
ENV RPK_KAFKA_BROKERS=redpanda:9092 LAG_EXPORTER_PORT=9101
EXPOSE 9101
CMD ["node", "/app/lag-exporter.mjs"]
