from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("learning", "0004_alter_planversion_generation_request_id_and_more")]

    operations = [
        migrations.AddField(
            model_name="activity",
            name="lesson_generated_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="activity",
            name="lesson_generation_request_id",
            field=models.UUIDField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="activity",
            name="lesson_provider_metadata",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="activity",
            name="lesson_schema_version",
            field=models.CharField(blank=True, max_length=20),
        ),
    ]
