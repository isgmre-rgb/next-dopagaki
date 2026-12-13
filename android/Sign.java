// APK に v2 署名して検証する（apksig 2.3.0 を使用）。
// java -cp apksig-2.3.0.jar Sign.java <keystore.p12> <storepass-file> <alias> <in.apk> <out.apk>
import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.FileInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;

public class Sign {
    public static void main(String[] a) throws Exception {
        char[] pass = Files.readString(Path.of(a[1])).trim().toCharArray();
        KeyStore ks = KeyStore.getInstance("PKCS12");
        try (FileInputStream in = new FileInputStream(a[0])) { ks.load(in, pass); }
        PrivateKey key = (PrivateKey) ks.getKey(a[2], pass);
        X509Certificate cert = (X509Certificate) ks.getCertificate(a[2]);
        ApkSigner.SignerConfig cfg = new ApkSigner.SignerConfig.Builder("DOPAGAKI", key, List.of(cert)).build();
        new ApkSigner.Builder(List.of(cfg))
                .setInputApk(new File(a[3])).setOutputApk(new File(a[4]))
                .setV1SigningEnabled(false).setV2SigningEnabled(true)  // v1 は新しいJDKでは作れない。Android 7以降は v2 で検証される
                .build().sign();
        ApkVerifier.Result r = new ApkVerifier.Builder(new File(a[4])).build().verify();
        if (!r.isVerified()) { System.err.println("署名の検証に失敗: " + r.getErrors()); System.exit(1); }
        System.out.println("署名OK  v1=" + r.isVerifiedUsingV1Scheme() + "  v2=" + r.isVerifiedUsingV2Scheme());
    }
}
