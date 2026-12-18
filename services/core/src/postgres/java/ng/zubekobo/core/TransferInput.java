package ng.zubekobo.core;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.Collections;
import java.util.UUID;
import org.springframework.http.MediaType;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

record TransferInput(UUID key, TransferStore.Command command) {
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    static TransferInput read(HttpServletRequest request) throws IOException {
        var keys = Collections.list(request.getHeaders("Idempotency-Key"));
        if (keys.size() != 1 || request.getContentType() == null) throw new Malformed();
        byte[] body = request.getInputStream().readNBytes(16_385);
        if (body.length > 16_384) throw new TooLarge();
        try {
            if (!MediaType.APPLICATION_JSON.includes(MediaType.parseMediaType(request.getContentType()))) {
                throw new Malformed();
            }
            var data = JSON.readTree(body);
            if (data == null || !data.isObject() || data.size() != 5 || !data.has("sourceId")
                    || !data.has("targetId") || !data.has("amountKobo") || !data.has("currency")
                    || !data.has("kind")) throw new Malformed();
            var amount = data.get("amountKobo");
            if (!amount.isIntegralNumber() || !amount.canConvertToLong()
                    || !"NGN".equals(data.get("currency").asString())
                    || !"INTERNAL".equals(data.get("kind").asString())) throw new TransferStore.Invalid();
            return new TransferInput(uuid(keys.getFirst()), new TransferStore.Command(
                    uuid(data.get("sourceId").asString()), uuid(data.get("targetId").asString()), amount.asLong()));
        } catch (JacksonException | IllegalArgumentException e) {
            throw new Malformed();
        }
    }

    private static UUID uuid(String text) {
        UUID value = UUID.fromString(text);
        if (!value.toString().equalsIgnoreCase(text)) throw new Malformed();
        return value;
    }

    static class Malformed extends RuntimeException {}
    static class TooLarge extends RuntimeException {}
}
