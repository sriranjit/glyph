# GlyphBook Mobile R8 / ProGuard rules (preserves Capacitor plugins & JS bridges while generating Google Play deobfuscation mapping)

-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep all GlyphBook native plugins, overlay service, alarm receiver, and quick tile
-keep class com.sriranjit.glyphbook.** { *; }

# Keep Capacitor & Cordova reflection targets
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep class org.apache.cordova.** { *; }

-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
    @com.getcapacitor.PluginMethod <methods>;
}

-dontwarn com.getcapacitor.**
-dontwarn com.capacitorjs.**
-dontwarn org.apache.cordova.**
