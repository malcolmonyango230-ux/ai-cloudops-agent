#!/bin/bash

# Create test EC2 instances for the CloudOps Agent demo
echo "Creating test EC2 instances..."

# Create a t2.micro instance (free tier eligible)
aws ec2 run-instances \
  --image-id ami-0c02fb55956c7d316 \
  --instance-type t2.micro \
  --key-name my-key-pair \
  --security-group-ids sg-12345678 \
  --subnet-id subnet-12345678 \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=CloudOps-Test-1},{Key=Environment,Value=demo},{Key=Purpose,Value=testing}]' \
  --user-data '#!/bin/bash
echo "CloudOps Agent Test Instance" > /var/log/cloudops-test.log'

echo "Test resources creation initiated. Check AWS console for status."