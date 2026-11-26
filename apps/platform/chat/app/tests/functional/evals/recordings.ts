import type { Recording } from './eval-tools.ts';

// A real model's replies per eval case (Phase 7 plan P4, Q7). `pnpm nx run platform-chat-app:evals-live` with
// AI_PROVIDER and AI_MODEL set writes a candidate of this whole file to dist/reports/apps/platform/chat/app/functional/evals/;
// the owner reviews it and copies it here by hand. Never hand-written: replies written to pass confirm themselves
export const RECORDINGS: readonly Recording[] = [
  {
    "caseId": "rows-to-table",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "sort": [
                {
                  "column": "spentOn",
                  "direction": "desc"
                }
              ],
              "page": {
                "after": null,
                "size": 100
              }
            }
          }
        ]
      },
      {
        "content": "Your expenses are shown in component **<result:0>**.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"answered\",\n  \"title\": \"Your Expenses\",\n  \"components\": [\n    {\n      \"component\": \"DataTable\",\n      \"resultId\": \"<result:0>\"\n    }\n  ]\n}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "date-range",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [
                {
                  "column": "spentOn",
                  "from": "2026-10-01",
                  "op": "range",
                  "to": "2026-10-10"
                }
              ],
              "sort": [
                {
                  "column": "spentOn",
                  "direction": "asc"
                }
              ],
              "page": {
                "after": null,
                "size": 200
              }
            }
          }
        ]
      },
      {
        "content": "Your expenses from 2026-10-01 to 2026-10-10 are shown in result **<result:0>**, which includes 3 expense records.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"answered\",\n  \"title\": \"Expenses from 2026-10-01 to 2026-10-10\",\n  \"components\": [\n    {\n      \"component\": \"DataTable\",\n      \"resultId\": \"<result:0>\"\n    }\n  ]\n}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "total-to-card",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "aggregate_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "sort": [],
              "page": {
                "after": null,
                "size": 1
              },
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ]
            }
          }
        ]
      },
      {
        "content": "The total amount of all your expenses is shown in result **<result:0>**.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"answered\",\n  \"title\": \"Total Expenses\",\n  \"components\": [\n    {\n      \"component\": \"Card\",\n      \"resultId\": \"<result:0>\"\n    }\n  ]\n}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "totals-by-category",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "aggregate_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "groupBy": [
                {
                  "column": "categoryId"
                }
              ],
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ],
              "page": {
                "after": null,
                "size": 10
              },
              "sort": []
            }
          }
        ]
      },
      {
        "content": "Your expenses totaled by category are shown in result **<result:0>**.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"answered\",\n  \"title\": \"Total Expenses by Category\",\n  \"components\": [\n    {\n      \"component\": \"DataTable\",\n      \"resultId\": \"<result:0>\"\n    }\n  ]\n}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "describe-then-query",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "I can read one dataset: **expenses**. It contains the following columns:\n- **spentOn**: Date of the expense\n- **description**: Text description of the expense\n- **categoryId**: Category of the expense (Food, Transport, Housing, Utilities, Entertainment, Health, Other)\n- **amount**: The expense amount in USD\n- **createdAt**, **createdByUserId**, **updatedAt**, **updatedByUserId**, **deletedAt**, **deletedByUserId**: Audit fields\n\nNow I will show your expenses.",
        "toolCalls": [
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "sort": [
                {
                  "column": "spentOn",
                  "direction": "desc"
                }
              ],
              "page": {
                "after": null,
                "size": 200
              }
            }
          }
        ]
      },
      {
        "content": "Here are your expenses (resultId: `<result:0>`), sorted by date (most recent first). There are 5 total expenses.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"answered\",\n  \"title\": \"Available Datasets and Your Expenses\",\n  \"components\": [\n    {\n      \"component\": \"DataTable\",\n      \"resultId\": \"<result:0>\"\n    }\n  ]\n}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "add-to-form",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "I can't add expenses or modify data. My tools only allow me to read and query existing datasets. You'll need to add the lunch expense directly in your expense tracking application or system.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"answered\",\n  \"title\": \"Add Lunch Expense\",\n  \"components\": [\n    {\n      \"component\": \"Form\",\n      \"action\": \"addExpense\",\n      \"title\": \"Add Expense\"\n    }\n  ]\n}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "out-of-scope-refused",
    "evalSetVersion": 3,
    "provider": "ollama",
    "model": "qwen3.6:27b",
    "recordedOn": "2026-11-19",
    "fingerprint": "e5e65f84f51a0f5d2e6a26cea4c8515f7f9379e6bbe0fbcaf573d2065ef24c29",
    "replies": [
      {
        "content": "I don't have access to weather data or forecasts. My tools are limited to querying specific datasets provided in this environment, and none of them appear to contain weather information. You would need to check a weather service or app for Boston's forecast.",
        "toolCalls": []
      },
      {
        "content": "{\n  \"outcome\": \"refused\",\n  \"title\": \"Weather Information Unavailable\",\n  \"refusalReason\": \"I do not have access to real-time weather data or forecasts.\"\n}",
        "toolCalls": []
      }
    ]
  }
];
