import java.nio.file.*;
import java.util.*;
import javax.tools.ToolProvider;

/** Portable JDK 21 entry point. Run from the project root. */
public class Build {
    static void run(String main, String... args) throws Exception {
        var command = new ArrayList<>(List.of(
            Path.of(System.getProperty("java.home"), "bin", System.getProperty("os.name").startsWith("Windows") ? "java.exe":"java").toString(),
            "-cp","build/lab-classes","ng.zubekobo.lab."+main));
        command.addAll(Arrays.asList(args));
        int status = new ProcessBuilder(command).inheritIO().start().waitFor();
        if (status!=0) System.exit(status);
    }
    public static void main(String[] args) throws Exception {
        if (args.length==0 || !Set.of("test","run").contains(args[0]))
            throw new IllegalArgumentException("Use java scripts/Build.java test OR java scripts/Build.java run");
        var compiler=ToolProvider.getSystemJavaCompiler();
        if(compiler==null || Runtime.version().feature()<21) throw new IllegalStateException("Install JDK 21");
        Files.createDirectories(Path.of("build/lab-classes"));
        var files=new ArrayList<>(List.of("-source","21","-target","21","-proc:none","-encoding","UTF-8","-d","build/lab-classes"));
        try(var tree=Files.walk(Path.of("examples/java-lab/src"))){
            tree.filter(p->p.toString().endsWith(".java")).map(Path::toString).forEach(files::add);
        }
        if(compiler.run(null,null,null,files.toArray(String[]::new))!=0) System.exit(1);
        if(args[0].equals("test")) {run("LedgerTest");run("HttpTest");}
        else run("Lab",args.length>1?args[1]:"8068");
    }
}
