import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

/**
 * Simulated On-Prem Java Booking Office.
 * Exports walk-in/phone reservation CSV batches and reads reconciled manifest CSVs.
 */
public class LegacyOfficeServer {
    public static void main(String[] args) throws Exception {
        String outboxDir = System.getenv().getOrDefault("LEGACY_OUTBOX_DIR", "./legacy-io/outbox");
        String inboxDir = System.getenv().getOrDefault("LEGACY_INBOX_DIR", "./legacy-io/inbox");
        Files.createDirectories(Path.of(outboxDir));
        Files.createDirectories(Path.of(inboxDir));

        HttpServer server = HttpServer.create(new InetSocketAddress(3005), 0);
        server.createContext("/health", exchange -> {
            byte[] body = "{\"status\":\"ok\",\"service\":\"legacy-java-office\"}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(body);
            }
        });

        server.createContext("/export-batch", exchange -> {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(405, -1);
                return;
            }
            String filename = "java_office_export_" + Instant.now().toEpochMilli() + ".csv";
            Path target = Path.of(outboxDir, filename);
            String csv = String.join("\n", List.of(
                "external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language",
                "JAVA-OFF-9001,44444444-4444-4444-8444-444444444402,walkin.ravi@keralatours.demo,Ravi Shankar,2,3700,en",
                "JAVA-OFF-9002,44444444-4444-4444-8444-444444444405,walkin.claire@keralatours.demo,Claire Dubois,1,950,fr",
                "JAVA-OFF-BAD1,44444444-4444-4444-8444-444444444402,broken@keralatours.demo,Invalid Seats,-3,0,en"
            )) + "\n";
            Files.writeString(target, csv, StandardCharsets.UTF_8);

            byte[] resp = ("{\"exported\":true,\"file\":\"" + filename + "\",\"rows\":3}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, resp.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(resp);
            }
        });

        server.setExecutor(null);
        server.start();
        System.out.println("legacy-java-office listening on :3005");
    }
}
