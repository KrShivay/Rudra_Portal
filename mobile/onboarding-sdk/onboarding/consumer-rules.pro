# Consumer ProGuard / R8 rules for dev.rd.onboarding SDK.
# Ensures host applications with isMinifyEnabled = true preserve SDK serialization and entry points.

-keepattributes *Annotation*,InnerClasses

# Keep public SDK entry-point Activity and Contract.
-keep class dev.rd.onboarding.OnboardingActivity { *; }
-keep class dev.rd.onboarding.OnboardingContract { *; }
-keep class dev.rd.onboarding.OnboardingContract$** { *; }

# Keep @Serializable models, enums, Companions, and generated $serializer classes.
-if @kotlinx.serialization.Serializable class dev.rd.onboarding.**
-keep class <1> { *; }
-if @kotlinx.serialization.Serializable class dev.rd.onboarding.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class dev.rd.onboarding.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class dev.rd.onboarding.**
-keep class <1>$serializer { *; }
