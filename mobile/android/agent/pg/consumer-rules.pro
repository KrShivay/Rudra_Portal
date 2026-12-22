# Consumer rules for :agent:pg.

# PgModule.tryLaunchCustomTab loads CustomTabsIntent$Builder via Class.forName reflection.
-keep class androidx.browser.customtabs.CustomTabsIntent {
    public void launchUrl(android.content.Context, android.net.Uri);
}
-keep class androidx.browser.customtabs.CustomTabsIntent$Builder {
    public <init>();
    public androidx.browser.customtabs.CustomTabsIntent build();
}
