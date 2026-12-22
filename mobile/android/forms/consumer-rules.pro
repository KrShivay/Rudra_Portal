# Consumer ProGuard / R8 rules for :forms

# Keep FormActivity launched via FormContract
-keep class dev.rd.kit.forms.FormActivity

# Keep WorkManager worker constructor instantiated via reflection
-keep class dev.rd.kit.forms.submit.SubmissionSyncWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Keep @Serializable models in dev.rd.kit.forms
-if @kotlinx.serialization.Serializable class dev.rd.kit.forms.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class dev.rd.kit.forms.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class dev.rd.kit.forms.**
-keep class <1>$serializer { *; }
