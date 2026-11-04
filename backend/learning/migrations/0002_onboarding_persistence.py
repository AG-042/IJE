import uuid

from django.db import migrations, models


def populate_client_draft_ids(apps, schema_editor):
    Goal = apps.get_model("learning", "Goal")
    for goal in Goal.objects.filter(client_draft_id__isnull=True).iterator():
        goal.client_draft_id = uuid.uuid4()
        goal.save(update_fields=("client_draft_id",))


class Migration(migrations.Migration):
    dependencies = [
        ("learning", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="goal",
            name="client_draft_id",
            field=models.UUIDField(editable=False, null=True),
        ),
        migrations.AddField(
            model_name="goal",
            name="onboarding_state",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="goal",
            name="preferred_approach",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="goal",
            name="time_available",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="onboardingresponse",
            name="question_data",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.RunPython(
            populate_client_draft_ids,
            reverse_code=migrations.RunPython.noop,
        ),
        migrations.AlterField(
            model_name="goal",
            name="client_draft_id",
            field=models.UUIDField(default=uuid.uuid4, editable=False),
        ),
        migrations.AddConstraint(
            model_name="goal",
            constraint=models.UniqueConstraint(
                fields=("learner", "client_draft_id"),
                name="unique_goal_draft_per_learner",
            ),
        ),
    ]
