import java.nio.file.*;
import java.util.regex.Pattern;
public class Guard {
    // Narrow starter check. Add Gitleaks before publishing.
    public static void main(String[] args) throws Exception {
        Pattern secret=Pattern.compile("sk-or-v1-[A-Za-z0-9_-]{18,}|gh[pousr]_[A-Za-z0-9]{25,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(?:ql)?://[^\\s:]+:[^\\s@]+@");
        int hits=0;
        try(var paths=Files.walk(Path.of("."))){
            for(Path p:paths.filter(q->Files.isRegularFile(q,LinkOption.NOFOLLOW_LINKS)).toList()){
                String name=p.getFileName().toString();
                String path=p.toString().replace('\\','/');
                if(path.matches(".*/(build|target|node_modules|[.]git|[.]venv|[.]next)/.*"))continue;
                if(name.startsWith(".env") && !name.equals(".env.example"))continue;
                // The git-ignored local credentials folder (database passwords, simulator keys). Keys anywhere else still fail.
                if(path.startsWith("./infra/.secrets/"))continue;
                if(name.matches(".*[.](pem|key|p12|jks)") ||
                    (name.matches(".*[.](java|md|js|mjs|cjs|json|yml|yaml|xml|html|css|example|sql|py|go|ts|tsx|txt)") &&
                     secret.matcher(Files.readString(p)).find())){
                    hits++;
                    System.err.println("Inspect possible secret in "+path);
                }
            }
        }
        if(hits>0) System.exit(1);
        System.out.println("PASS | limited local secret-pattern check");
    }
}
