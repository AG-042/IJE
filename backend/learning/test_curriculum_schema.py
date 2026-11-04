from copy import deepcopy

from django.test import SimpleTestCase

from .services.curriculum_schema import (
    CURRICULUM_SCHEMA_VERSION,
    MAX_ACTIVITIES,
    CurriculumPlanDraft,
    CurriculumValidationError,
    validate_curriculum_payload,
)


def evidence(key, description):
    return {
        "key": key,
        "kind": "artifact",
        "description": description,
        "success_criteria": ["The result is complete and can be reviewed."],
    }


def valid_curriculum():
    return {
        "schema_version": CURRICULUM_SCHEMA_VERSION,
        "title": "Practical data analysis journey",
        "summary": "Learn to inspect data and communicate a useful finding.",
        "estimated_duration_weeks": 4,
        "learning_outcomes": [
            "Inspect a structured dataset confidently.",
            "Explain a supported finding to another person.",
        ],
        "milestones": [
            {
                "key": "data-foundations",
                "position": 1,
                "title": "Understand the data",
                "objective": "Build a reliable process for inspecting structured data.",
                "activities": [
                    {
                        "key": "inspect-a-dataset",
                        "position": 1,
                        "kind": "lesson",
                        "title": "Inspect a dataset",
                        "objective": "Recognize columns, values, types, and missing data.",
                        "instructions": "Work through a small dataset and note its structure.",
                        "estimated_minutes": 35,
                        "expected_evidence": [
                            evidence(
                                "dataset-notes",
                                "A short set of accurate observations about the dataset.",
                            )
                        ],
                        "resource_searches": [
                            {
                                "key": "tabular-data-guide",
                                "position": 1,
                                "title": "Guide to inspecting tabular data",
                                "purpose": "Introduce a repeatable first-pass inspection process.",
                                "search_query": "beginner guide inspect tabular dataset columns missing values",
                                "preferred_formats": ["article", "documentation"],
                                "selection_criteria": [
                                    "Uses a small practical example.",
                                    "Explains missing values without advanced prerequisites.",
                                ],
                            }
                        ],
                        "exercises": [],
                    },
                    {
                        "key": "report-a-finding",
                        "position": 2,
                        "kind": "practice",
                        "title": "Report one useful finding",
                        "objective": "Support a concise finding with values from the dataset.",
                        "instructions": "Choose one question, calculate an answer, and explain it.",
                        "estimated_minutes": 60,
                        "expected_evidence": [
                            evidence(
                                "supported-finding",
                                "A concise finding supported by a calculation.",
                            )
                        ],
                        "resource_searches": [],
                        "exercises": [
                            {
                                "key": "finding-writeup",
                                "position": 1,
                                "title": "Write up the finding",
                                "instructions": "State the question, method, result, and implication.",
                                "evidence_keys": ["supported-finding"],
                                "rubric": [
                                    {
                                        "key": "finding-accuracy",
                                        "label": "Accuracy and support",
                                        "description": "The finding follows from the presented values.",
                                        "evidence_key": "supported-finding",
                                        "weight_percent": 100,
                                    }
                                ],
                                "max_attempts": None,
                            }
                        ],
                    },
                ],
            }
        ],
    }


class CurriculumSchemaTests(SimpleTestCase):
    def assert_invalid(self, payload, code=None):
        with self.assertRaises(CurriculumValidationError) as captured:
            validate_curriculum_payload(payload)
        if code:
            self.assertIn(code, {issue.code for issue in captured.exception.issues})
        return captured.exception

    def test_accepts_and_serializes_a_complete_curriculum(self):
        curriculum = validate_curriculum_payload(valid_curriculum())

        self.assertIsInstance(curriculum, CurriculumPlanDraft)
        self.assertEqual(curriculum.schema_version, CURRICULUM_SCHEMA_VERSION)
        self.assertEqual(curriculum.milestones[0].activities[1].kind, "practice")
        self.assertEqual(
            curriculum.model_dump(mode="json")["milestones"][0]["activities"][0][
                "resource_searches"
            ][0]["search_query"],
            "beginner guide inspect tabular dataset columns missing values",
        )

    def test_json_schema_is_strict_and_contains_no_resource_url(self):
        schema = CurriculumPlanDraft.model_json_schema()
        resource_schema = schema["$defs"]["ResourceSearchIntent"]

        self.assertEqual(schema["type"], "object")
        self.assertNotIn("anyOf", schema)
        object_schemas = [schema, *schema["$defs"].values()]
        for object_schema in object_schemas:
            if object_schema.get("type") != "object":
                continue
            self.assertFalse(object_schema["additionalProperties"])
            self.assertEqual(
                set(object_schema["required"]),
                set(object_schema["properties"]),
            )
        self.assertNotIn("url", resource_schema["properties"])
        self.assertEqual(
            schema["properties"]["schema_version"]["const"],
            CURRICULUM_SCHEMA_VERSION,
        )

    def test_rejects_missing_unknown_blank_invalid_enum_and_malformed_fields(self):
        cases = []

        missing = valid_curriculum()
        missing.pop("title")
        cases.append((missing, "missing"))

        unknown = valid_curriculum()
        unknown["unexpected"] = True
        cases.append((unknown, "extra_forbidden"))

        blank = valid_curriculum()
        blank["summary"] = "   "
        cases.append((blank, "string_too_short"))

        invalid_enum = valid_curriculum()
        invalid_enum["milestones"][0]["activities"][0]["kind"] = "lecture"
        cases.append((invalid_enum, "literal_error"))

        malformed = valid_curriculum()
        malformed["estimated_duration_weeks"] = "several"
        cases.append((malformed, "int_parsing"))

        for payload, code in cases:
            with self.subTest(code=code):
                self.assert_invalid(payload, code)

    def test_rejects_resource_urls_in_generation_output(self):
        payload = valid_curriculum()
        payload["milestones"][0]["activities"][0]["resource_searches"][0][
            "url"
        ] = "https://example.com/unverified"

        error = self.assert_invalid(payload, "extra_forbidden")

        self.assertEqual(
            error.issues[0].path,
            "$.milestones[0].activities[0].resource_searches[0].url",
        )

    def test_rejects_duplicate_keys_and_non_contiguous_positions(self):
        duplicate = valid_curriculum()
        duplicate["milestones"][0]["activities"][0]["expected_evidence"][0][
            "key"
        ] = "inspect-a-dataset"
        self.assert_invalid(duplicate, "duplicate_stable_key")

        milestone_position = valid_curriculum()
        milestone_position["milestones"][0]["position"] = 2
        self.assert_invalid(milestone_position, "invalid_position_sequence")

        activity_position = valid_curriculum()
        activity_position["milestones"][0]["activities"][1]["position"] = 3
        self.assert_invalid(activity_position, "invalid_position_sequence")

    def test_rejects_more_than_the_maximum_journey_size(self):
        too_many_milestones = valid_curriculum()
        template = too_many_milestones["milestones"][0]
        too_many_milestones["milestones"] = [
            {
                **deepcopy(template),
                "key": f"milestone-{index}",
                "position": index,
            }
            for index in range(1, 10)
        ]
        self.assert_invalid(too_many_milestones, "too_long")

        too_many_activities = valid_curriculum()
        milestone_template = too_many_activities["milestones"][0]
        activity_template = milestone_template["activities"][0]

        def activities(start, stop):
            return [
                {
                    **deepcopy(activity_template),
                    "key": f"activity-{index}",
                    "position": index,
                    "expected_evidence": [
                        evidence(
                            f"evidence-{index}",
                            f"Evidence for activity {index}.",
                        )
                    ],
                    "resource_searches": [],
                }
                for index in range(start, stop)
            ]

        too_many_activities["milestones"] = [
            {
                **deepcopy(milestone_template),
                "key": "milestone-one",
                "position": 1,
                "activities": activities(1, 22),
            },
            {
                **deepcopy(milestone_template),
                "key": "milestone-two",
                "position": 2,
                "activities": activities(22, MAX_ACTIVITIES + 2),
            },
        ]
        self.assert_invalid(too_many_activities, "too_many_activities")

    def test_rejects_practice_without_an_exercise(self):
        payload = valid_curriculum()
        payload["milestones"][0]["activities"][1]["exercises"] = []

        self.assert_invalid(payload, "missing_exercise")

    def test_rejects_cross_activity_evidence_references(self):
        payload = valid_curriculum()
        exercise = payload["milestones"][0]["activities"][1]["exercises"][0]
        exercise["evidence_keys"] = ["dataset-notes"]
        exercise["rubric"][0]["evidence_key"] = "dataset-notes"

        self.assert_invalid(payload, "invalid_evidence_reference")

    def test_rejects_incomplete_or_misweighted_rubrics(self):
        misweighted = valid_curriculum()
        misweighted["milestones"][0]["activities"][1]["exercises"][0]["rubric"][
            0
        ]["weight_percent"] = 90
        self.assert_invalid(misweighted, "invalid_rubric_weight")

        uncovered = valid_curriculum()
        activity = uncovered["milestones"][0]["activities"][1]
        activity["expected_evidence"].append(
            evidence("clear-explanation", "A clear explanation of the finding.")
        )
        activity["exercises"][0]["evidence_keys"].append("clear-explanation")
        self.assert_invalid(uncovered, "uncovered_evidence")

    def test_validation_error_is_retryable_and_does_not_echo_payload(self):
        payload = valid_curriculum()
        payload["summary"] = "private learner context that must not be echoed"
        payload.pop("title")

        error = self.assert_invalid(payload)
        error_data = error.as_dict()

        self.assertEqual(error_data["code"], "invalid_curriculum")
        self.assertTrue(error_data["retryable"])
        self.assertEqual(error_data["issues"][0]["path"], "$.title")
        self.assertNotIn(payload["summary"], str(error))
        self.assertNotIn(payload["summary"], str(error_data))
