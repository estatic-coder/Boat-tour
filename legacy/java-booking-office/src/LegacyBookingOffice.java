import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Mock on-prem Java booking office (Stage 1, prompt layout /legacy/java-booking-office).
 * Plain Java 17, no dependencies. The running demo uses services/legacy-java-office
 * (HTTP simulator); this file-based variant follows the prompt drop-folder contract:
 *   export  -> writes group-manifest CSVs into LEGACY_INBOUND_DIR  (/drop/inbound)
 *   import  -> reads reconciled bookings CSVs from LEGACY_OUTBOUND_DIR (/drop/outbound)
 * CSV columns: external_ref,departure_id,tour_code,guest_email,guest_name,seats,amount_inr,language
 * (legacy-sync consumes the subset it needs; tour_code is validated here locally.)
 */
public final class LegacyBookingOffice {
    private static final Set<String> KNOWN_TOUR_CODES = Set.of("ALLEPPEY_BOAT", "MUNNAR_HIKE", "TRIVANDRUM_WALK");
    private static final String HEADER = "external_ref,departure_id,tour_code,guest_email,guest_name,seats,amount_inr,language";

    // Demo departure IDs mirror packages/shared-types DEMO_IDS.
    private static final String DEP_EXPORT_OK = "44444444-4444-4444-8444-444444444402";
    private static final String DEP_ALT = "44444444-4444-4444-8444-444444444401";

    public static void main(String[] args) throws Exception {
        String mode = args.length > 0 ? args[0] : "export";
        Path inbound = Path.of(env("LEGACY_INBOUND_DIR", "./drop/inbound"));
        Path outbound = Path.of(env("LEGACY_OUTBOUND_DIR", "./drop/outbound"));
        Files.createDirectories(inbound);
        Files.createDirectories(outbound);

        switch (mode) {
            case "export" -> exportBatch(inbound, has(args, "--demo"));
            case "export-schedule" -> {
                long intervalSec = Long.parseLong(env("EXPORT_INTERVAL_SECONDS", "60"));
                System.out.println("legacy-office: scheduled export every " + intervalSec + "s -> " + inbound);
                while (true) {
                    exportBatch(inbound, false);
                    Thread.sleep(intervalSec * 1000L);
                }
            }
            case "import" -> {
                String file = args.length > 1 ? args[1] : "reconciled_manifest.csv";
                importBatch(outbound.resolve(file));
            }
            default -> {
                System.err.println("usage: LegacyBookingOffice [export [--demo] | export-schedule | import <file>]");
                System.exit(2);
            }
        }
    }

    static void exportBatch(Path inboundDir, boolean demo) throws IOException {
        String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
        Path out = inboundDir.resolve("group_manifest_" + stamp + ".csv");
        List<String> lines = new ArrayList<>();
        lines.add(HEADER);
        lines.add("JAVA-OFFICE-001," + DEP_EXPORT_OK + ",ALLEPPEY_BOAT,ravi@example.com,Ravi Menon,2,3700,en");
        lines.add("JAVA-OFFICE-002," + DEP_ALT + ",ALLEPPEY_BOAT,priya@example.com,Priya Nair,3,5550,ml");
        lines.add("JAVA-OFFICE-003," + DEP_EXPORT_OK + ",ALLEPPEY_BOAT,arun@example.com,Arun Kumar,1,1850,hi");
        if (demo) {
            // Deliberately malformed demo rows: unknown tour code, negative seats.
            lines.add("JAVA-BAD-001," + DEP_EXPORT_OK + ",UNKNOWN_TOUR,arun@example.com,Arun Kumar,1,1850,en");
            lines.add("JAVA-BAD-002," + DEP_EXPORT_OK + ",ALLEPPEY_BOAT,arun@example.com,Arun Kumar,-2,0,en");
        }
        Files.write(out, lines, StandardCharsets.UTF_8);
        System.out.println("legacy-office: exported " + (lines.size() - 1) + " rows -> " + out);
    }

    static void importBatch(Path file) throws IOException {
        if (!Files.exists(file)) {
            System.err.println("legacy-office: inbound file not found: " + file);
            System.exit(1);
        }
        List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
        int valid = 0;
        List<String> problems = new ArrayList<>();
        for (int i = 1; i < lines.size(); i++) {
            String line = lines.get(i).trim();
            if (line.isEmpty()) continue;
            String error = validateRow(line.split(",", -1));
            if (error == null) {
                valid++;
            } else {
                problems.add("row " + (i + 1) + ": " + error);
            }
        }
        System.out.println("legacy-office: imported " + file.getFileName() + " valid=" + valid + " invalid=" + problems.size());
        for (String p : problems) System.out.println("  INVALID " + p);
    }

    /** Returns null when valid, else a human-readable reason (mirrors legacy-sync rules). */
    static String validateRow(String[] cols) {
        if (cols.length < 8) return "expected 8 columns, got " + cols.length;
        String externalRef = cols[0].trim();
        String departureId = cols[1].trim();
        String tourCode = cols[2].trim();
        String email = cols[3].trim();
        String name = cols[4].trim();
        String seatsRaw = cols[5].trim();
        String amountRaw = cols[6].trim();
        String language = cols[7].trim();
        if (externalRef.length() < 3) return "external_ref too short";
        if (!departureId.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")) {
            return "departure_id is not a UUID";
        }
        if (!KNOWN_TOUR_CODES.contains(tourCode)) return "unknown tour_code: " + tourCode;
        if (!email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) return "guest_email malformed";
        if (name.length() < 2) return "guest_name too short";
        try {
            int seats = Integer.parseInt(seatsRaw);
            if (seats < 1 || seats > 20) return "seats out of range (1..20): " + seats;
            int amount = Integer.parseInt(amountRaw);
            if (amount < 0) return "amount_inr negative: " + amount;
        } catch (NumberFormatException e) {
            return "seats/amount_inr not an integer";
        }
        if (!Set.of("en", "ml", "hi", "fr").contains(language)) return "unknown language: " + language;
        return null;
    }

    private static String env(String name, String fallback) {
        String v = System.getenv(name);
        return (v == null || v.isBlank()) ? fallback : v;
    }

    private static boolean has(String[] args, String flag) {
        for (String a : args) if (a.equals(flag)) return true;
        return false;
    }
}
