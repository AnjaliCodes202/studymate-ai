import os
import re

app_dir = os.path.abspath('app')
prefixes = ['api', 'config', 'loaders', 'schemas', 'services']
pattern = re.compile(r'^from (' + '|'.join(prefixes) + r')(\.| )')

modified_files = []

for root, dirs, files in os.walk(app_dir):
    # Ensure __init__.py exists
    init_file = os.path.join(root, '__init__.py')
    if not os.path.exists(init_file):
        open(init_file, 'w').close()
        print(f"Created {init_file}")

    for file in files:
        if file.endswith('.py'):
            filepath = os.path.join(root, file)
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
            
            new_content = []
            changed = False
            for line in content.splitlines():
                match = pattern.search(line)
                if match:
                    new_line = pattern.sub(r'from app.\1\2', line)
                    new_content.append(new_line)
                    changed = True
                    print(f"{filepath} ||| {line} ||| {new_line}")
                else:
                    new_content.append(line)
            
            if changed:
                with open(filepath, 'w', encoding='utf-8') as f:
                    f.write('\n'.join(new_content) + '\n')
                modified_files.append(filepath)

print("Modified files:", len(modified_files))
