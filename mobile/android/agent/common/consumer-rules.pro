# Consumer rules for :agent:common (generated BFF AppModels & shared agent models).

# Keep @Serializable models, enums, Companions, and $serializer classes in agent modules.
-if @kotlinx.serialization.Serializable class com.application.rdagent.**
-keep class <1> { *; }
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
