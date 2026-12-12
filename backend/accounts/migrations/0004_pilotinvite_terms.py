from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0003_pilotbudget_pilotinvite")]
    operations = [
        migrations.AddField(
            model_name="pilotinvite", name="terms_version",
            field=models.CharField(blank=True, default="", max_length=32),
        ),
        migrations.AddField(
            model_name="pilotinvite", name="terms_accepted_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
