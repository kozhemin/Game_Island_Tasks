package config

import (
	"bufio"
	"os"
	"strings"
)

type Config struct {
	Port           string
	DataDir        string
	ParentLogin    string
	ParentPassword string
	ChildLogin     string
	ChildPassword  string
	DevMode        bool
}

func Load() Config {
	cfg := Config{
		Port:           "8099",
		DataDir:        "./data",
		ParentLogin:    "parent",
		ParentPassword: "parent123",
		ChildLogin:     "child",
		ChildPassword:  "child123",
	}

	fileValues := readEnvFiles()

	pick := func(key string, dst *string) {
		if value, ok := os.LookupEnv(key); ok && value != "" {
			*dst = value
			return
		}
		if value, ok := fileValues[key]; ok && value != "" {
			*dst = value
		}
	}

	pick("PORT", &cfg.Port)
	pick("DATA_DIR", &cfg.DataDir)
	pick("PARENT_LOGIN", &cfg.ParentLogin)
	pick("PARENT_PASSWORD", &cfg.ParentPassword)
	pick("CHILD_LOGIN", &cfg.ChildLogin)
	pick("CHILD_PASSWORD", &cfg.ChildPassword)

	cfg.DevMode = isTruthy(os.Getenv("DEV_MODE")) || isTruthy(fileValues["DEV_MODE"])

	return cfg
}

func isTruthy(value string) bool {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "1", "true", "yes":
		return true
	default:
		return false
	}
}

func readEnvFiles() map[string]string {
	values := map[string]string{}
	for _, path := range []string{".env", "../.env"} {
		fileValues, err := parseEnvFile(path)
		if err != nil {
			continue
		}
		for key, value := range fileValues {
			if _, ok := values[key]; !ok {
				values[key] = value
			}
		}
	}
	return values
}

func parseEnvFile(path string) (map[string]string, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	values := map[string]string{}
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), `"'`)
		if key != "" {
			values[key] = value
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	return values, nil
}
