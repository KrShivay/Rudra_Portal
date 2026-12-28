# App-level R8 rules (library modules supply their own consumer-rules.pro).

-if @kotlinx.serialization.Serializable class com.application.rdsales.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class com.application.rdsales.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class com.application.rdsales.**
-keep class <1>$serializer { *; }
