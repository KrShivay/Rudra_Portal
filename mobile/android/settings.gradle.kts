pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "field-kit"
include(":ui", ":core", ":session", ":camera", ":location", ":forms", ":biometric", ":demo", ":onboarding", ":onboarding-demo")
include(":agent:common", ":agent:app", ":agent:sandbox", ":agent:dashboard", ":agent:recharge", ":agent:bbps", ":agent:credit", ":agent:settlement", ":agent:dmt", ":agent:aeps", ":agent:upi", ":agent:pg", ":agent:cms", ":agent:network", ":agent:registration")
include(":sales:app")
