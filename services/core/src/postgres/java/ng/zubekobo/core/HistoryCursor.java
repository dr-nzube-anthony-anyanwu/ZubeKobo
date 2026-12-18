package ng.zubekobo.core;

import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import static java.nio.charset.StandardCharsets.US_ASCII;

// A position is the last returned payment ID, authenticated for this session and account.
// The exact timestamp stays in PostgreSQL, avoiding any loss of fractional precision.
final class HistoryCursor {
    private static byte[] tag(String capability, UUID account, UUID payment) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(capability.getBytes(US_ASCII), "HmacSHA256"));
            return mac.doFinal(("history:v1:" + account + ":" + payment).getBytes(US_ASCII));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static String encode(String capability, UUID account, UUID payment) {
        var bytes = ByteBuffer.allocate(48).putLong(payment.getMostSignificantBits())
                .putLong(payment.getLeastSignificantBits()).put(tag(capability, account, payment));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes.array());
    }

    static UUID decode(String capability, UUID account, String cursor) {
        if (!cursor.matches("[A-Za-z0-9_-]{64}")) throw new TransferInput.Malformed();
        var bytes = ByteBuffer.wrap(Base64.getUrlDecoder().decode(cursor));
        var payment = new UUID(bytes.getLong(), bytes.getLong());
        byte[] supplied = new byte[32];
        bytes.get(supplied);
        if (!MessageDigest.isEqual(supplied, tag(capability, account, payment))) throw new TransferInput.Malformed();
        return payment;
    }
}
