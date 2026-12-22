# App-level R8 rules (library modules supply their own consumer-rules.pro).

# Keep RD intent capture provider class and its entry points intact in release builds.
-keep class com.application.rdagent.aeps.IntentRdCaptureProvider { *; }
-keep class com.application.rdagent.aeps.IntentRdCaptureProvider$Companion { *; }

# Keep @Serializable classes and their generated $serializer / Companion in app package if any.
-if @kotlinx.serialization.Serializable class com.application.rdagent.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class com.application.rdagent.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class com.application.rdagent.**
-keep class <1>$serializer { *; }
