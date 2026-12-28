# Consumer rules for :session.
-if @kotlinx.serialization.Serializable class dev.rd.session.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class dev.rd.session.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class dev.rd.session.**
-keep class <1>$serializer { *; }
